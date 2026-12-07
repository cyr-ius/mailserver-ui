"""OpenID Connect authorization-code flow helpers.

The configuration is passed in from the caller (loaded from the database via
:mod:`app.services.settings_service`). Discovery metadata is fetched from the
issuer's ``.well-known`` document and cached per issuer for an hour; the cache is
reset explicitly when the issuer changes. The flow is stateless on the server:
the ``state``, the ``nonce`` and the PKCE ``code_verifier`` are carried in a
short-lived signed cookie (:func:`encode_state`) and checked on callback
(:func:`decode_state`).

The ID token is checked in full: its signature against the provider's JWKS
(asymmetric algorithms only), and its ``iss``, ``aud``, ``exp`` and ``nonce``
claims. The issuer advertised by the discovery document must be the configured
one.

Outgoing calls honour ``HTTP_PROXY``, ``HTTPS_PROXY`` and ``NO_PROXY``, have a
timeout and read at most :data:`_MAX_RESPONSE_BYTES`.
"""

import base64
import hashlib
import json
import logging
import secrets
import time
from typing import Any

import httpx
import jwt

from ..auth import Role, SessionUser, highest_role
from ..config import DEFAULT_TIMEOUT, get_settings
from ..models.settings_models import OidcSettings

logger = logging.getLogger(__name__)


class OIDCError(Exception):
    """Raised when the OIDC provider returns an error or invalid data."""


# Discovery documents keyed by issuer URL, with the fetch timestamp.
_discovery_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_DISCOVERY_TTL_S = 3600.0
# Largest provider response read; discovery, token and userinfo answers are small.
_MAX_RESPONSE_BYTES = 1024 * 1024
# Clock skew tolerated on the ID token expiry.
_ID_TOKEN_LEEWAY_S = 60
# Signature algorithms accepted for an ID token: asymmetric only, never "none"
# nor an HMAC that a forged token could choose.
_ID_TOKEN_ALGORITHMS = frozenset(
    {"RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512", "EdDSA"}
)


#: Lifetime of the signed state that carries the flow from the login to the callback.
STATE_TTL_S = 600
_STATE_ALGORITHM = "HS256"


def encode_state(state: str, nonce: str, code_verifier: str) -> str:
    """Sign the OIDC state, nonce and PKCE verifier into a short-lived token."""
    payload = {
        "state": state,
        "nonce": nonce,
        "code_verifier": code_verifier,
        "exp": int(time.time()) + STATE_TTL_S,
    }
    token: str = jwt.encode(payload, get_settings().signing_key, algorithm=_STATE_ALGORITHM)
    return token


def decode_state(token: str) -> dict[str, str] | None:
    """Return the OIDC state payload, or None when invalid or expired."""
    try:
        payload: dict[str, str] = jwt.decode(
            token,
            get_settings().signing_key,
            algorithms=[_STATE_ALGORITHM],
            options={"require": ["exp"]},
        )
        return payload
    except jwt.InvalidTokenError:
        return None


def new_pkce_pair() -> tuple[str, str]:
    """Return a PKCE ``(code_verifier, code_challenge)`` pair, method ``S256``."""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


async def _request_json(
    method: str,
    url: str,
    *,
    data: dict[str, str] | None = None,
    auth: tuple[str, str] | None = None,
    headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Send a request to the provider and return its JSON object, size-bounded."""
    async with (
        httpx.AsyncClient(timeout=DEFAULT_TIMEOUT) as client,
        client.stream(method, url, data=data, auth=auth, headers=headers) as resp,
    ):
        if resp.status_code != httpx.codes.OK:
            raise OIDCError(f"{method} {url} failed: HTTP {resp.status_code}")
        body = bytearray()
        async for chunk in resp.aiter_bytes():
            body.extend(chunk)
            if len(body) > _MAX_RESPONSE_BYTES:
                raise OIDCError(f"{method} {url}: response too large")
    try:
        document = json.loads(body)
    except ValueError as exc:
        raise OIDCError(f"{method} {url}: invalid JSON") from exc
    if not isinstance(document, dict):
        raise OIDCError(f"{method} {url}: unexpected response")
    return document


def reset_discovery_cache() -> None:
    """Drop cached discovery documents (call when the issuer changes)."""
    _discovery_cache.clear()


async def _discover(config: OidcSettings) -> dict[str, Any]:
    """Return the issuer's OpenID configuration, cached per issuer for an hour."""
    issuer = config.issuer.rstrip("/")
    now = time.monotonic()
    cached = _discovery_cache.get(issuer)
    if cached and now - cached[0] < _DISCOVERY_TTL_S:
        return cached[1]

    document = await _request_json("GET", issuer + "/.well-known/openid-configuration")
    advertised = document.get("issuer")
    if not isinstance(advertised, str) or advertised.rstrip("/") != issuer:
        raise OIDCError("The discovery document advertises another issuer")
    _discovery_cache[issuer] = (now, document)
    return document


async def authorization_url(
    config: OidcSettings, state: str, nonce: str, code_challenge: str
) -> str:
    """Build the provider authorization URL (code flow with PKCE)."""
    meta = await _discover(config)
    endpoint = meta["authorization_endpoint"]
    params = {
        "client_id": config.client_id,
        "response_type": "code",
        "scope": config.scope,
        "redirect_uri": config.redirect_uri,
        "state": state,
        "nonce": nonce,
        "code_challenge": code_challenge,
        "code_challenge_method": "S256",
    }
    query = httpx.QueryParams(params)
    return f"{endpoint}?{query}"


async def exchange_code(config: OidcSettings, code: str, code_verifier: str) -> dict[str, Any]:
    """Exchange an authorization code, proven by its PKCE verifier, for tokens.

    Authenticates via HTTP Basic (``client_secret_basic``) rather than putting
    the secret in the request body, matching the default client authentication
    method expected by providers such as Authelia.
    """
    meta = await _discover(config)
    data = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": config.redirect_uri,
        "code_verifier": code_verifier,
    }
    try:
        return await _request_json(
            "POST",
            meta["token_endpoint"],
            data=data,
            auth=(config.client_id, config.client_secret),
        )
    except OIDCError:
        logger.warning("OIDC token exchange failed")
        raise


async def _signing_key(meta: dict[str, Any], raw: str) -> tuple[Any, str]:
    """Return the provider key that signed ``raw`` and its algorithm."""
    try:
        header = jwt.get_unverified_header(raw)
    except jwt.InvalidTokenError as exc:
        raise OIDCError(f"Invalid ID token: {exc}") from exc
    algorithm = header.get("alg")
    if algorithm not in _ID_TOKEN_ALGORITHMS:
        raise OIDCError(f"Unsupported ID token algorithm: {algorithm!r}")
    jwks_uri = meta.get("jwks_uri")
    if not isinstance(jwks_uri, str) or not jwks_uri:
        raise OIDCError("Provider exposes no jwks_uri")
    try:
        keys = jwt.PyJWKSet.from_dict(await _request_json("GET", jwks_uri)).keys
    except jwt.PyJWTError as exc:
        raise OIDCError(f"Invalid provider key set: {exc}") from exc
    kid = header.get("kid")
    matching = [key for key in keys if kid is None or key.key_id == kid]
    if len(matching) != 1:
        raise OIDCError("No single provider key matches the ID token")
    return matching[0].key, str(algorithm)


async def validate_id_token(
    config: OidcSettings, tokens: dict[str, Any], nonce: str
) -> dict[str, Any]:
    """Return the claims of the ID token, once its signature and claims are verified.

    The signature must come from a key of the provider's JWKS; ``iss``, ``aud``,
    ``exp`` and ``nonce`` must match.
    """
    raw = tokens.get("id_token")
    if not isinstance(raw, str):
        raise OIDCError("The token response holds no ID token")
    meta = await _discover(config)
    key, algorithm = await _signing_key(meta, raw)
    try:
        claims: dict[str, Any] = jwt.decode(
            raw,
            key,
            algorithms=[algorithm],
            options={"require": ["iss", "sub", "aud", "exp", "nonce"]},
            audience=config.client_id,
            # The configured issuer, with or without its trailing slash: the
            # discovery document already had to advertise that very issuer.
            issuer=(config.issuer.rstrip("/"), config.issuer.rstrip("/") + "/"),
            leeway=_ID_TOKEN_LEEWAY_S,
        )
    except jwt.InvalidTokenError as exc:
        raise OIDCError(f"Invalid ID token: {exc}") from exc
    if not secrets.compare_digest(str(claims["nonce"]), nonce):
        raise OIDCError("ID token nonce mismatch")
    return claims


async def fetch_userinfo(config: OidcSettings, access_token: str, subject: str) -> dict[str, Any]:
    """Fetch the userinfo claims, which must describe ``subject`` (the ID token's ``sub``)."""
    meta = await _discover(config)
    endpoint = meta.get("userinfo_endpoint")
    if not endpoint:
        raise OIDCError("Provider exposes no userinfo endpoint")
    claims = await _request_json(
        "GET", endpoint, headers={"Authorization": f"Bearer {access_token}"}
    )
    if claims.get("sub") != subject:
        raise OIDCError("The userinfo subject differs from the ID token subject")
    return claims


def _claim_groups(claims: dict[str, Any], claim_name: str) -> list[str]:
    """Return the group values for ``claim_name`` as a list of strings."""
    raw = claims.get(claim_name)
    if raw is None:
        return []
    if isinstance(raw, str):
        return [raw]
    if isinstance(raw, list):
        return [str(item) for item in raw]
    return []


def _in_group(claims: dict[str, Any], claim_name: str, expected: str) -> bool:
    """Return True when ``claim_name`` lists ``expected``, and both are configured."""
    if not (claim_name and expected):
        return False
    return expected in _claim_groups(claims, claim_name)


def map_claims_to_user(config: OidcSettings, claims: dict[str, Any]) -> SessionUser | None:
    """Map OIDC claims to a SessionUser, applying group-based role mapping.

    The admin group maps to ``admin`` and the manager group to
    ``mailbox_manager``; a user in neither group is a ``guest``, whom an
    administrator can later promote through a local group.

    Returns ``None`` when ``restrict_to_groups`` is set and the user belongs to
    neither group (access denied).
    """
    username = claims.get("preferred_username") or claims.get("email") or claims.get("sub", "")
    display_name = claims.get("name") or username

    matched: list[Role] = []
    if _in_group(claims, config.admin_group_claim, config.admin_group):
        matched.append("admin")
    if _in_group(claims, config.manager_group_claim, config.manager_group):
        matched.append("mailbox_manager")

    if not matched and config.restrict_to_groups:
        logger.info("OIDC user %r denied: not in any authorized group", username)
        return None

    return SessionUser(
        username=str(username),
        display_name=str(display_name),
        role=highest_role(matched),
        provider="oidc",
    )
