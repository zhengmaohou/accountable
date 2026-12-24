"""Who the backend lets in. Outside local mode, these use an invented Supabase
project on this computer, with signing keys made as the tests run.
"""

import base64
import hashlib
import hmac
import json
import threading
import time
from collections.abc import Iterator
from dataclasses import asdict, dataclass, field
from http.server import BaseHTTPRequestHandler
from socketserver import ThreadingTCPServer
from typing import Annotated, Any
from uuid import uuid4

import jwt
import pytest
from accountable import sign_in
from accountable.sign_in import TEAMMATES, SignedIn, signed_in
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from jwt.algorithms import ECAlgorithm, RSAAlgorithm

USER_ID = "5f0c1c1e-8d3b-4a57-9a39-2f6f1f0b7a11"
KEYS_PATH = "/auth/v1/.well-known/jwks.json"

app = FastAPI()


@app.get("/who")
def who(person: Annotated[SignedIn, Depends(signed_in)]) -> SignedIn:
    return person


def ask(token: str | None, scheme: str = "Bearer"):
    headers = {} if token is None else {"Authorization": f"{scheme} {token}"}
    return TestClient(app).get("/who", headers=headers)


@pytest.fixture(scope="session")
def signing_keys() -> dict[str, Any]:
    return {
        "ES256": ec.generate_private_key(ec.SECP256R1()),
        "RS256": rsa.generate_private_key(public_exponent=65537, key_size=2048),
    }


@pytest.fixture(scope="session")
def published_keys(signing_keys) -> bytes:
    """The public half of each key, as a Supabase project publishes them."""
    ec_key = ECAlgorithm.to_jwk(signing_keys["ES256"].public_key(), as_dict=True)
    rsa_key = RSAAlgorithm.to_jwk(signing_keys["RS256"].public_key(), as_dict=True)
    keys = [{**key, "kid": alg, "alg": alg, "use": "sig"} for alg, key in (("ES256", ec_key), ("RS256", rsa_key))]
    return json.dumps({"keys": keys}).encode()


@dataclass
class Project:
    """An invented Supabase project, and what it says when asked for its keys."""

    url: str
    signing_keys: dict[str, Any]
    reply: bytes
    status: int = 200
    drops_connections: bool = False
    seconds_to_answer: float = 0
    paths_asked_for: list[str] = field(default_factory=list)

    def claims(self, **changes: Any) -> dict[str, Any]:
        claims = {
            "iss": f"{self.url}/auth/v1",
            "aud": "authenticated",
            "sub": USER_ID,
            "email": "sam@accountable.example",
            "iat": int(time.time()),
            "exp": int(time.time()) + 3600,
            "is_anonymous": False,
            "user_metadata": {"display_name": "Sam Carter"},
        }
        return {name: value for name, value in {**claims, **changes}.items() if value is not None}

    def token(self, alg: str = "ES256", *, key: Any = None, kid: str | None = None, **changes: Any) -> str:
        key = key or self.signing_keys[alg]
        return jwt.encode(self.claims(**changes), key, algorithm=alg, headers={"kid": kid or alg})


@pytest.fixture
def project(signing_keys, published_keys, monkeypatch) -> Iterator[Project]:
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            invented.paths_asked_for.append(self.path)
            time.sleep(invented.seconds_to_answer)
            if invented.drops_connections:
                return
            self.send_response(invented.status)
            self.end_headers()
            self.wfile.write(invented.reply)

        def log_message(self, format: str, *args: Any) -> None:
            pass

    with ThreadingTCPServer(("127.0.0.1", 0), Handler) as server:
        # A name of its own, so no test can be given keys kept from another.
        url = f"http://127.0.0.1:{server.server_address[1]}/{uuid4()}"
        invented = Project(url, signing_keys, published_keys)
        monkeypatch.delenv("ACCOUNTABLE_LOCAL")
        monkeypatch.delenv("RENDER", raising=False)
        monkeypatch.setenv("DATABASE_URL", "postgresql://db.example/postgres")
        monkeypatch.setenv("SUPABASE_URL", url)
        monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "invented")
        threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()
        yield invented
        server.shutdown()


def segment(part: dict[str, Any] | bytes) -> str:
    raw = part if isinstance(part, bytes) else json.dumps(part).encode()
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


# --- Outside local mode ---


@pytest.mark.parametrize("alg", ["ES256", "RS256"])
def test_a_good_token_says_who_is_signed_in(project, alg):
    reply = ask(project.token(alg))
    assert reply.status_code == 200
    assert reply.json() == {"id": USER_ID, "email": "sam@accountable.example", "name": "Sam Carter"}
    assert all(path.endswith(KEYS_PATH) for path in project.paths_asked_for)


@pytest.mark.parametrize(
    "metadata", [None, {}, {"display_name": ""}, {"display_name": "  "}, {"display_name": 7}, "Sam"]
)
def test_without_a_display_name_there_is_no_name(project, metadata):
    reply = ask(project.token(user_metadata=metadata))
    assert reply.status_code == 200
    assert reply.json()["name"] is None


@pytest.mark.parametrize(
    "changes",
    [
        pytest.param({"exp": int(time.time()) - 3600}, id="out of date"),
        pytest.param({"exp": None}, id="no expiry"),
        pytest.param({"sub": None}, id="no user id"),
        pytest.param({"sub": ""}, id="blank user id"),
        pytest.param({"is_anonymous": True}, id="anonymous"),
        pytest.param({"iss": "https://another-project.example/auth/v1"}, id="another project's"),
        pytest.param({"iss": None}, id="no project"),
        pytest.param({"aud": "anon"}, id="not for a signed-in user"),
        pytest.param({"aud": None}, id="for nobody in particular"),
    ],
)
def test_a_token_with_the_wrong_claims_is_refused(project, changes):
    assert ask(project.token(**changes)).status_code == 401


def test_an_altered_token_is_refused(project):
    header, _, signature = project.token().split(".")
    altered = segment(project.claims(sub="someone-else"))
    assert ask(f"{header}.{altered}.{signature}").status_code == 401


@pytest.mark.parametrize("kid", ["ES256", "unknown"])
def test_a_token_signed_with_another_key_is_refused(project, kid):
    another = ec.generate_private_key(ec.SECP256R1())
    assert ask(project.token(key=another, kid=kid)).status_code == 401


def test_a_token_signed_with_the_public_key_as_a_shared_secret_is_refused(project):
    """The classic trick: the public key is no secret, so anyone could sign with it this way."""
    public_key = project.signing_keys["RS256"].public_key()
    secret = public_key.public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo)
    signing_input = f"{segment({'alg': 'HS256', 'typ': 'JWT', 'kid': 'RS256'})}.{segment(project.claims())}"
    signature = hmac.new(secret, signing_input.encode(), hashlib.sha256).digest()
    assert ask(f"{signing_input}.{segment(signature)}").status_code == 401


def test_an_unsigned_token_is_refused(project):
    token = f"{segment({'alg': 'none', 'typ': 'JWT', 'kid': 'ES256'})}.{segment(project.claims())}."
    assert ask(token).status_code == 401


@pytest.mark.parametrize("token", [None, "nonsense", "a.b.c", "....", "null"])
def test_no_token_or_nonsense_is_refused_without_asking_supabase(project, token):
    assert ask(token).status_code == 401
    assert project.paths_asked_for == []


def test_a_token_sent_another_way_is_refused(project):
    token = project.token()
    assert ask(token, scheme="Basic").status_code == 401
    assert TestClient(app).get("/who", params={"token": token, "credentials": token}).status_code == 401


def test_a_refusal_is_json_and_says_to_sign_in(project):
    reply = ask(None)
    assert reply.json() == {"detail": "Sign in to use Accountable."}
    assert reply.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize("teammate", TEAMMATES, ids=lambda teammate: teammate.name)
def test_a_made_up_teammate_is_refused(project, teammate):
    assert ask(teammate.id).status_code == 401


# --- When Supabase can't be reached ---


@pytest.mark.parametrize(
    "trouble",
    [
        pytest.param({"drops_connections": True}, id="no reply"),
        pytest.param({"status": 500}, id="an error"),
        pytest.param({"reply": b"<html>Back soon</html>"}, id="a page"),
        pytest.param({"reply": b'{"keys": []}'}, id="no keys"),
    ],
)
def test_a_token_that_cant_be_checked_gives_503_and_not_401(project, trouble):
    for name, value in trouble.items():
        setattr(project, name, value)
    reply = ask(project.token())
    assert reply.status_code == 503
    assert reply.json() == {"detail": "Couldn't check your sign-in. Try again in a moment."}


def test_it_gives_up_waiting_for_the_keys(project, monkeypatch):
    assert sign_in.KEYS_TIMEOUT == 5
    monkeypatch.setattr(sign_in, "KEYS_TIMEOUT", 0.05)
    project.seconds_to_answer = 0.3
    assert ask(project.token()).status_code == 503


def test_it_recovers_once_supabase_is_back(project):
    project.status = 500
    assert ask(project.token()).status_code == 503
    project.status = 200
    assert ask(project.token()).status_code == 200


def test_the_keys_are_kept_for_ten_minutes(project, monkeypatch):
    now = time.monotonic
    assert ask(project.token()).status_code == 200
    monkeypatch.setattr(time, "monotonic", lambda: now() + 9.9 * 60)
    project.status = 500
    assert ask(project.token()).status_code == 200
    assert len(project.paths_asked_for) == 1
    monkeypatch.setattr(time, "monotonic", lambda: now() + 10.1 * 60)
    assert ask(project.token()).status_code == 503


# --- Local mode ---


def test_the_made_up_teammates():
    assert [teammate.name for teammate in TEAMMATES] == ["Dana Brooks", "Theo Grant", "Mei Sato"]
    assert all(teammate.email.endswith(".example") for teammate in TEAMMATES)


@pytest.mark.parametrize("teammate", TEAMMATES, ids=lambda teammate: teammate.name)
def test_a_made_up_teammate_can_sign_in_in_local_mode(teammate):
    reply = ask(teammate.id)
    assert reply.status_code == 200
    assert reply.json() == asdict(teammate)


@pytest.mark.parametrize("token", [None, "someone-else", "Dana Brooks", USER_ID])
def test_nobody_else_can_sign_in_in_local_mode(token):
    assert ask(token).status_code == 401


def test_local_mode_refuses_a_real_token_and_never_asks_supabase(project, monkeypatch):
    monkeypatch.setenv("ACCOUNTABLE_LOCAL", "1")
    assert ask(project.token()).status_code == 401
    assert project.paths_asked_for == []
