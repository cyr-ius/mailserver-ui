"""OpenID Connect flow (``app.services.oidc``): PKCE, discovery and ID token checks."""

import base64
import hashlib
import json
import time
from typing import Any

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app.models.settings_models import OidcSettings
from app.services import oidc

pytestmark = pytest.mark.anyio

ISSUER = "https://idp.example.test"
CLIENT_ID = "mailserver-ui"
NONCE = "nonce-of-the-state-cookie"
KID = "provider-key-1"

# Test keys, generated for this run only.
_PROVIDER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_FORGER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def _jwks() -> dict[str, Any]:
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(_PROVIDER_KEY.public_key()))
    return {"keys": [jwk | {"kid": KID, "alg": "RS256", "use": "sig"}]}


@pytest.fixture
def config(monkeypatch: pytest.MonkeyPatch) -> OidcSettings:
    """OIDC settings whose provider answers without any network call."""
    metadata = {
        "issuer": ISSUER,
        "authorization_endpoint": f"{ISSUER}/authorize",
        "token_endpoint": f"{ISSUER}/token",
        "jwks_uri": f"{ISSUER}/jwks",
    }

    async def discover(_config: OidcSettings) -> dict[str, Any]:
        return metadata

    async def request_json(method: str, url: str, **_kwargs: Any) -> dict[str, Any]:
        assert (method, url) == ("GET", metadata["jwks_uri"])
        return _jwks()

    monkeypatch.setattr(oidc, "_discover", discover)
    monkeypatch.setattr(oidc, "_request_json", request_json)
    return OidcSettings(enabled=True, issuer=ISSUER, client_id=CLIENT_ID)


def _tokens(key: Any = _PROVIDER_KEY, algorithm: str = "RS256", **overrides: Any) -> dict[str, Any]:
    """A token response whose ID token has the given claims (``None`` drops one)."""
    claims = {
        "iss": ISSUER,
        "aud": CLIENT_ID,
        "sub": "subject-1",
        "nonce": NONCE,
        "exp": int(time.time()) + 300,
    } | overrides
    payload = {name: value for name, value in claims.items() if value is not None}
    return {"id_token": jwt.encode(payload, key, algorithm, headers={"kid": KID})}


async def test_authorization_url_carries_an_s256_pkce_challenge(config: OidcSettings) -> None:
    verifier, challenge = oidc.new_pkce_pair()
    params = httpx.URL(await oidc.authorization_url(config, "state", NONCE, challenge)).params
    expected = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=")
    assert params["code_challenge"] == expected.decode()
    assert (params["code_challenge_method"], params["response_type"]) == ("S256", "code")


@pytest.mark.parametrize(
    "tokens",
    [
        _tokens(key=_FORGER_KEY),
        _tokens(key="a-shared-secret-anyone-could-pick-0123", algorithm="HS256"),
        _tokens(nonce="replayed-nonce"),
        _tokens(nonce=None),
        _tokens(iss="https://other-idp.example.test"),
        _tokens(aud="another-client"),
        _tokens(exp=int(time.time()) - 3600),
    ],
    ids=[
        "forged-signature",
        "hmac-algorithm",
        "wrong-nonce",
        "no-nonce",
        "wrong-issuer",
        "wrong-audience",
        "expired",
    ],
)
async def test_id_token_is_refused_unless_signature_and_claims_match(
    config: OidcSettings, tokens: dict[str, Any]
) -> None:
    assert (await oidc.validate_id_token(config, _tokens(), NONCE))["sub"] == "subject-1"
    with pytest.raises(oidc.OIDCError):
        await oidc.validate_id_token(config, tokens, NONCE)


async def test_discovery_advertising_another_issuer_is_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def request_json(_method: str, _url: str, **_kwargs: Any) -> dict[str, Any]:
        return {"issuer": "https://attacker.example.test"}

    monkeypatch.setattr(oidc, "_request_json", request_json)
    oidc.reset_discovery_cache()
    config = OidcSettings(enabled=True, issuer=ISSUER, client_id=CLIENT_ID)
    with pytest.raises(oidc.OIDCError):
        await oidc.authorization_url(config, "state", NONCE, "challenge")
