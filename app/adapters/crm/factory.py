"""Build the CRM adapter of a tenant from its CRM type (tenants.crm_type)."""

from collections.abc import Callable
from functools import lru_cache

import httpx
from fastapi import Request

from app.adapters.crm.base import CRMAdapter, CRMError
from app.adapters.crm.generic_http import GenericHttpCRMAdapter
from app.adapters.crm.voice_assistant import VoiceAssistantCRMAdapter
from app.db.models import Tenant
from app.domain.types import CrmType
from app.security import decrypt
from app.settings import get_settings

CRMAdapterFactory = Callable[[Tenant], CRMAdapter]


class UnknownCRMType(CRMError):  # noqa: N818 - domain name
    """The tenant has a CRM type that has no adapter."""


class CRMConfigError(CRMError):
    """The settings of the CRM type are missing or wrong."""


@lru_cache
def _shared_http() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=15)


def _generic(tenant: Tenant) -> GenericHttpCRMAdapter:
    return GenericHttpCRMAdapter(
        base_url=tenant.crm_base_url,
        client_id=tenant.crm_client_id,
        client_secret=decrypt(tenant.crm_client_secret_enc),
        webhook_secret=decrypt(tenant.crm_webhook_secret_enc)
        if tenant.crm_webhook_secret_enc
        else None,
        http=_shared_http(),
        authorize_base_url=get_settings().crm_authorize_base_override or None,
    )


def _voice_assistant(tenant: Tenant) -> VoiceAssistantCRMAdapter:
    options = tenant.crm_options or {}
    missing = [k for k in ("api_url", "business") if not options.get(k)]
    if not tenant.crm_api_key_enc:
        missing.append("api_key")
    if missing or not tenant.crm_api_key_enc:
        raise CRMConfigError(
            f'CRM type "voice_assistant" of tenant "{tenant.name}" ({tenant.id}) needs: '
            f"{', '.join(missing)}. Set them in the admin panel: Connections -> CRM connection."
        )
    return VoiceAssistantCRMAdapter(
        login=_generic(tenant),  # user login stays with the OAuth CRM of the tenant
        api_url=str(options["api_url"]),
        api_key=decrypt(tenant.crm_api_key_enc),
        business=str(options["business"]),
        http=_shared_http(),
    )


BUILDERS: dict[str, Callable[[Tenant], CRMAdapter]] = {
    CrmType.GENERIC_HTTP: _generic,
    CrmType.VOICE_ASSISTANT: _voice_assistant,
}


def build_crm_adapter(tenant: Tenant) -> CRMAdapter:
    builder = BUILDERS.get(tenant.crm_type)
    if builder is None:
        known = ", ".join(sorted(BUILDERS))
        raise UnknownCRMType(
            f'Unknown CRM type "{tenant.crm_type}" of tenant "{tenant.name}" ({tenant.id}). '
            f"Known types: {known}. Set the type in the admin panel: Connections -> CRM connection."
        )
    return builder(tenant)


def get_crm_adapter_factory(request: Request) -> CRMAdapterFactory:
    """FastAPI dependency: the factory of the runtime dependencies."""
    factory: CRMAdapterFactory = request.app.state.deps.crm_factory
    return factory
