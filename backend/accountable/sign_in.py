"""Who's signed in: checks Supabase's token, or takes a made-up teammate in local mode."""

import json
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from accountable import settings

# Public-key signatures only, so nobody can sign a token with a key that's published.
ALGORITHMS = ["ES256", "RS256"]
KEYS_KEPT_FOR = 10 * 60
KEYS_TIMEOUT = 5
# How far, in seconds, this computer's clock and Supabase's can differ.
CLOCK_LEEWAY = 30


@dataclass(frozen=True)
class SignedIn:
    """The person a sign-in belongs to. Without a display name, name is None."""

    id: str
    email: str
    name: str | None


# Their ids aren't UUIDs, so they can never be a real Supabase user's.
TEAMMATES = [
    SignedIn(**teammate)
    for teammate in json.loads((settings.ROOT / "shared" / "teammates.json").read_text(encoding="utf-8"))
]

_bearer = HTTPBearer(auto_error=False)


def signed_in(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]) -> SignedIn:
    """The person who sent this request, or a 401 if nobody's signed in."""
    person = _person(credentials.credentials) if credentials else None
    if person is None:
        raise HTTPException(401, "Sign in to use Accountable.", headers={"WWW-Authenticate": "Bearer"})
    return person


def _person(token: str) -> SignedIn | None:
    if settings.is_local():
        return next((teammate for teammate in TEAMMATES if teammate.id == token), None)
    try:
        return _supabase_user(token, project=settings.supabase().url)
    except jwt.PyJWTError:
        return None


def _supabase_user(token: str, project: str) -> SignedIn | None:
    # Looked at first, so most bad tokens can't make a call to Supabase.
    header = jwt.get_unverified_header(token)
    if header.get("alg") not in ALGORITHMS or "kid" not in header:
        return None
    issuer = f"{project}/auth/v1"
    claims = jwt.decode(
        token,
        _signing_key(issuer, token),
        algorithms=ALGORITHMS,
        audience="authenticated",
        issuer=issuer,
        leeway=CLOCK_LEEWAY,
        options={"require": ["exp", "sub"]},
    )
    if not claims["sub"] or claims.get("is_anonymous"):
        return None
    return SignedIn(id=claims["sub"], email=claims.get("email") or "", name=_display_name(claims))


def _display_name(claims: dict[str, Any]) -> str | None:
    """People can set this themselves, so it could be anything."""
    metadata = claims.get("user_metadata")
    name = metadata.get("display_name") if isinstance(metadata, dict) else None
    return name.strip() or None if isinstance(name, str) else None


@lru_cache
def _published_keys(issuer: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{issuer}/.well-known/jwks.json", lifespan=KEYS_KEPT_FOR, timeout=KEYS_TIMEOUT)


def _signing_key(issuer: str, token: str) -> jwt.PyJWK:
    try:
        return _published_keys(issuer).get_signing_key_from_jwt(token)
    except (jwt.PyJWKClientConnectionError, jwt.PyJWKSetError, OSError, ValueError) as error:
        # Not a 401, which would sign everyone out whenever Supabase has a problem.
        raise HTTPException(503, "Couldn't check your sign-in. Try again in a moment.") from error
