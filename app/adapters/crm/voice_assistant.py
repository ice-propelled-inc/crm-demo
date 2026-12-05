"""CRM adapter for the database of the voice assistant (crm-demo: Supabase, `crm-api` function).

The voice assistant books appointments: a service of the business at a free time, with a staff
member.
An order of the module is one appointment. Statuses come from the status check (no webhooks).

Contract: POST `api_url` (the crm-api function), header `x-crm-api-key`,
JSON {"action", "business", ...}:

    catalog     -> {"currency", "items": [{"id", "name", "price_min", "price_max", "price_note",
                                           "duration_min", "urgent"}]}
    free_slots  {"service_id", "date"?, "time"?, "limit"?}
                -> {"slots": [{"start", "label", "resource_id", "resource"}]}
    book        {"service_id", "start", "name", "phone", "notes"?, "client_ref"?}
                -> {"appointment_id", "status", "when", "assigned_to"}
                   (a busy slot: HTTP 409 {"error", "nearest"})
    status      {"appointment_id"} -> {"appointment_id", "status", "start", "when"}
    cancel      {"appointment_id"} -> {"appointment_id", "status"}

Errors: {"error": "<text>"} with HTTP 4xx/5xx.

User login (OAuth) is not in this database: it goes to the CRM of `login` (the tenant's OAuth CRM).
"""

from collections.abc import Mapping
from decimal import Decimal
from typing import Any

import httpx

from app.adapters.crm.base import (
    CatalogEntry,
    CreatedBooking,
    CreatedOrder,
    CRMAdapter,
    CRMError,
    CrmUser,
    FreeSlot,
    OAuthTokens,
    OrderLine,
    OrderState,
    OrderStatusEvent,
)
from app.domain.types import OrderStatus

# Appointment statuses of the voice assistant -> order statuses of the module.
STATUS_MAP: dict[str, OrderStatus] = {
    "draft": OrderStatus.IN_PROGRESS,
    "filled": OrderStatus.IN_PROGRESS,
    "completed": OrderStatus.COMPLETED,
    "cancelled": OrderStatus.CANCELLED,
    "missed": OrderStatus.CANCELLED,
}


class VoiceAssistantCRMAdapter(CRMAdapter):
    supports_booking = True

    def __init__(
        self,
        *,
        login: CRMAdapter,
        api_url: str,
        api_key: str,
        business: str,
        http: httpx.AsyncClient | None = None,
    ) -> None:
        self._login = login
        self._api_url = api_url
        self._api_key = api_key
        self._business = business
        self._http = http or httpx.AsyncClient(timeout=15)

    async def _call(self, action: str, **payload: Any) -> dict[str, Any]:
        body = {"action": action, "business": self._business, **payload}
        try:
            response = await self._http.post(
                self._api_url, json=body, headers={"x-crm-api-key": self._api_key}
            )
        except httpx.HTTPError as exc:
            raise CRMError(f"Voice assistant database is not reachable: {exc}") from exc
        try:
            data: dict[str, Any] = response.json()
        except ValueError:
            data = {}
        if response.is_error:
            text = str(data.get("error") or f"HTTP {response.status_code}")
            nearest = data.get("nearest")
            if nearest:
                text += ". Nearest free slots: " + ", ".join(
                    str(s.get("label") or s.get("start")) for s in nearest
                )
            raise CRMError(text)
        return data

    @staticmethod
    def _status(raw: str) -> OrderStatus:
        try:
            return STATUS_MAP[raw]
        except KeyError as exc:
            raise CRMError(f"Unknown appointment status: {raw!r}") from exc

    # --- login: the OAuth CRM of the tenant ---
    def authorization_url(self, *, state: str, redirect_uri: str, code_challenge: str) -> str:
        return self._login.authorization_url(
            state=state, redirect_uri=redirect_uri, code_challenge=code_challenge
        )

    async def exchange_code(
        self, *, code: str, redirect_uri: str, code_verifier: str
    ) -> OAuthTokens:
        return await self._login.exchange_code(
            code=code, redirect_uri=redirect_uri, code_verifier=code_verifier
        )

    async def get_current_user(self, user_access_token: str) -> CrmUser:
        return await self._login.get_current_user(user_access_token)

    # --- catalog and appointments ---
    async def get_catalog(self) -> list[CatalogEntry]:
        data = await self._call("catalog")
        currency = data.get("currency")
        entries = []
        for item in data.get("items", []):
            low, high = item.get("price_min"), item.get("price_max")
            price = f"{low}-{high} {currency}" if high and high != low else f"{low} {currency}"
            note = f" ({item['price_note']})" if item.get("price_note") else ""
            entries.append(
                CatalogEntry(
                    external_id=str(item["id"]),
                    name=str(item["name"]),
                    description=f"About {item.get('duration_min')} min, {price}{note}",
                    price=Decimal(str(low)) if low is not None else None,
                    currency=currency,
                    attributes={
                        "price_max": high,
                        "duration_min": item.get("duration_min"),
                        "urgent": bool(item.get("urgent")),
                    },
                )
            )
        return entries

    async def get_free_slots(
        self, *, service_id: str, date: str | None = None, time: str | None = None, limit: int = 5
    ) -> list[FreeSlot]:
        payload: dict[str, Any] = {"service_id": service_id, "limit": limit}
        if date:
            payload["date"] = date
        if time:
            payload["time"] = time
        data = await self._call("free_slots", **payload)
        return [
            FreeSlot(
                start=str(s["start"]),
                label=str(s.get("label") or s["start"]),
                resource_id=s.get("resource_id"),
                resource=s.get("resource"),
            )
            for s in data.get("slots", [])
        ]

    async def book(
        self,
        *,
        client_ref: str,
        service_id: str,
        start: str,
        name: str,
        phone: str,
        notes: str | None = None,
    ) -> CreatedBooking:
        payload: dict[str, Any] = {
            "service_id": service_id,
            "start": start,
            "name": name,
            "phone": phone,
            "client_ref": client_ref,
        }
        if notes:
            payload["notes"] = notes
        data = await self._call("book", **payload)
        return CreatedBooking(
            crm_order_id=str(data["appointment_id"]),
            status=self._status(str(data.get("status", "filled"))),
            when=str(data.get("when") or start),
            assigned_to=data.get("assigned_to"),
        )

    async def create_order(self, *, client_ref: str, lines: list[OrderLine]) -> CreatedOrder:
        raise CRMError("This CRM books appointments: use get_free_slots and book_appointment")

    async def get_order_status(self, crm_order_id: str) -> OrderState:
        data = await self._call("status", appointment_id=crm_order_id)
        return OrderState(crm_order_id, self._status(str(data["status"])), None)

    async def cancel_order(self, crm_order_id: str) -> OrderState:
        data = await self._call("cancel", appointment_id=crm_order_id)
        return OrderState(crm_order_id, self._status(str(data["status"])), None)

    def parse_webhook(self, headers: Mapping[str, str], body: bytes) -> OrderStatusEvent:
        raise CRMError(
            "The voice assistant database sends no webhooks: statuses come from the status check"
        )
