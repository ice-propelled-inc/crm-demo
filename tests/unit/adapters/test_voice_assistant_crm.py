"""CRM type of a tenant and the voice assistant adapter (crm-api is faked in-process)."""

import json
import uuid
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest

from app.adapters.crm.base import CRMError, OrderLine
from app.adapters.crm.factory import CRMConfigError, UnknownCRMType, build_crm_adapter
from app.adapters.crm.mock import MockCRMAdapter
from app.adapters.crm.voice_assistant import VoiceAssistantCRMAdapter
from app.agent.tools import tools_for
from app.db.models import Tenant
from app.domain.types import OrderStatus
from app.security import encrypt

API = "https://voice.test/functions/v1/crm-api"
KEY = "test-key"


def _tenant(crm_type: str, **extra: Any) -> Tenant:
    return Tenant(
        id=uuid.uuid4(),
        name="Shop",
        crm_base_url="http://mock/crm",
        crm_client_id="c",
        crm_client_secret_enc=encrypt("s"),
        crm_type=crm_type,
        **extra,
    )


class FakeCrmApi:
    """The crm-api Edge Function: one business with one service and one free slot."""

    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []
        self.appointments: dict[str, str] = {}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.headers.get("x-crm-api-key") != KEY:
            return httpx.Response(401, json={"error": "Invalid CRM API key"})
        body = json.loads(request.content)
        self.requests.append(body)
        if body["business"] != "dental":
            return httpx.Response(400, json={"error": f'Unknown business "{body["business"]}"'})
        action = body["action"]
        if action == "catalog":
            return httpx.Response(
                200,
                json={
                    "currency": "CAD",
                    "items": [
                        {
                            "id": "cleaning",
                            "name": "Cleaning",
                            "price_min": 120,
                            "price_max": 180,
                            "price_note": None,
                            "duration_min": 45,
                            "urgent": False,
                        },
                    ],
                },
            )
        if action == "free_slots":
            return httpx.Response(
                200,
                json={
                    "slots": [
                        {
                            "start": "2026-12-08T09:00",
                            "label": "Tuesday, December 8 at 9:00 AM",
                            "resource_id": "carter",
                            "resource": "Dr. Carter",
                        },
                    ]
                },
            )
        if action == "book":
            if body["start"] != "2026-12-08T09:00":
                return httpx.Response(
                    409,
                    json={
                        "error": "This slot is not free",
                        "nearest": [
                            {
                                "start": "2026-12-08T09:00",
                                "label": "Tuesday, December 8 at 9:00 AM",
                            },
                        ],
                    },
                )
            appointment_id = str(uuid.uuid4())
            self.appointments[appointment_id] = "filled"
            return httpx.Response(
                200,
                json={
                    "appointment_id": appointment_id,
                    "status": "filled",
                    "when": "Tuesday, December 8 at 9:00 AM",
                    "assigned_to": "Dr. Carter",
                },
            )
        appointment = self.appointments.get(body.get("appointment_id", ""))
        if appointment is None:
            return httpx.Response(404, json={"error": "Appointment not found"})
        if action == "cancel":
            self.appointments[body["appointment_id"]] = "cancelled"
        return httpx.Response(
            200,
            json={
                "appointment_id": body["appointment_id"],
                "status": self.appointments[body["appointment_id"]],
            },
        )


@pytest.fixture
def api() -> FakeCrmApi:
    return FakeCrmApi()


@pytest.fixture
async def crm(api: FakeCrmApi) -> AsyncIterator[VoiceAssistantCRMAdapter]:
    async with httpx.AsyncClient(transport=httpx.MockTransport(api)) as http:
        yield VoiceAssistantCRMAdapter(
            login=MockCRMAdapter(), api_url=API, api_key=KEY, business="dental", http=http
        )


# --- CRM type of the tenant ---


def test_unknown_crm_type_fails_with_a_clear_error() -> None:
    with pytest.raises(UnknownCRMType) as err:
        build_crm_adapter(_tenant("salesforce"))
    text = str(err.value)
    assert 'Unknown CRM type "salesforce"' in text
    assert "generic_http, voice_assistant" in text
    assert "admin panel" in text


def test_known_crm_types_build_their_adapters() -> None:
    assert not build_crm_adapter(_tenant("generic_http")).supports_booking
    voice = build_crm_adapter(
        _tenant(
            "voice_assistant",
            crm_options={"api_url": API, "business": "dental"},
            crm_api_key_enc=encrypt(KEY),
        )
    )
    assert isinstance(voice, VoiceAssistantCRMAdapter)


def test_voice_assistant_without_settings_names_what_is_missing() -> None:
    with pytest.raises(CRMConfigError) as err:
        build_crm_adapter(_tenant("voice_assistant", crm_options={"api_url": API}))
    assert "business, api_key" in str(err.value)


def test_booking_crm_gets_booking_tools_instead_of_create_order(
    crm: VoiceAssistantCRMAdapter,
) -> None:
    names = [t.name for t in tools_for(crm)]
    assert "create_order" not in names
    assert {"get_free_slots", "book_appointment"} <= set(names)
    assert "create_order" in [t.name for t in tools_for(MockCRMAdapter())]


# --- orders in the voice assistant database ---


async def test_catalog(crm: VoiceAssistantCRMAdapter, api: FakeCrmApi) -> None:
    [item] = await crm.get_catalog()
    assert (item.external_id, item.name, item.currency) == ("cleaning", "Cleaning", "CAD")
    assert "45 min" in (item.description or "")
    assert api.requests[0] == {"action": "catalog", "business": "dental"}


async def test_booking_lifecycle(crm: VoiceAssistantCRMAdapter) -> None:
    [slot] = await crm.get_free_slots(service_id="cleaning", date="2026-12-08")
    assert slot.resource == "Dr. Carter"
    booked = await crm.book(
        client_ref="client-1",
        service_id="cleaning",
        start=slot.start,
        name="Ann Lee",
        phone="+14165550100",
    )
    assert booked.status is OrderStatus.IN_PROGRESS
    assert booked.assigned_to == "Dr. Carter"
    state = await crm.get_order_status(booked.crm_order_id)
    assert state.status is OrderStatus.IN_PROGRESS
    cancelled = await crm.cancel_order(booked.crm_order_id)
    assert cancelled.status is OrderStatus.CANCELLED


async def test_busy_slot_error_names_the_nearest_slots(crm: VoiceAssistantCRMAdapter) -> None:
    with pytest.raises(CRMError, match=r"not free. Nearest free slots: Tuesday"):
        await crm.book(
            client_ref="c", service_id="cleaning", start="2026-12-08T10:00", name="Ann", phone="1"
        )


async def test_product_orders_and_webhooks_are_refused(crm: VoiceAssistantCRMAdapter) -> None:
    with pytest.raises(CRMError, match="books appointments"):
        await crm.create_order(client_ref="c", lines=[OrderLine("cleaning", 1)])
    with pytest.raises(CRMError, match="no webhooks"):
        crm.parse_webhook({}, b"{}")


async def test_wrong_key_and_business(api: FakeCrmApi) -> None:
    async with httpx.AsyncClient(transport=httpx.MockTransport(api)) as http:
        bad_key = VoiceAssistantCRMAdapter(
            login=MockCRMAdapter(), api_url=API, api_key="x", business="dental", http=http
        )
        with pytest.raises(CRMError, match="Invalid CRM API key"):
            await bad_key.get_catalog()
        bad_biz = VoiceAssistantCRMAdapter(
            login=MockCRMAdapter(), api_url=API, api_key=KEY, business="nope", http=http
        )
        with pytest.raises(CRMError, match='Unknown business "nope"'):
            await bad_biz.get_catalog()
