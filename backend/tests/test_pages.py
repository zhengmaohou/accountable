"""The built frontend, served beside the API. These use a small invented build."""

from pathlib import Path

import pytest
from accountable import pages
from fastapi import FastAPI
from fastapi.testclient import TestClient

PAGE = "<!doctype html><title>Accountable</title>"
SCRIPT = "console.log('hello')"
SECRET = "nobody should read this"


@pytest.fixture
def built(tmp_path) -> Path:
    folder = tmp_path / "dist"
    (folder / "assets").mkdir(parents=True)
    (folder / "index.html").write_text(PAGE)
    (folder / "favicon.svg").write_text("<svg/>")
    (folder / "assets" / "index-1a2b3c.js").write_text(SCRIPT)
    (folder / "assets" / "font-4d5e6f.woff2").write_bytes(b"font")
    (tmp_path / "secret.txt").write_text(SECRET)
    return folder


@pytest.fixture
def app(built) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/api/meta")
    def meta() -> dict[str, str]:
        return {"from": "the API"}

    pages.serve_pages(app, built)
    return app


@pytest.fixture
def client(app) -> TestClient:
    return TestClient(app)


def get_exactly(app: FastAPI, path: str):
    """Asks for this path as it stands. A client would tidy away any `..` first."""

    async def with_path(scope, receive, send):
        await app({**scope, "path": path}, receive, send)

    return TestClient(with_path).get("/")


@pytest.mark.parametrize("address", ["/", "/index.html", "/deals", "/contacts/12", "/nothing/here", "/api-guide"])
def test_every_address_outside_the_api_gets_the_page(client, address):
    reply = client.get(address)
    assert reply.status_code == 200
    assert reply.text == PAGE
    assert reply.headers["content-type"].startswith("text/html")


@pytest.mark.parametrize(
    "address, content, media_type",
    [
        ("/assets/index-1a2b3c.js", SCRIPT, "text/javascript"),
        ("/assets/font-4d5e6f.woff2", "font", "application/octet-stream"),
        ("/favicon.svg", "<svg/>", "image/svg+xml"),
    ],
)
def test_a_built_file_is_served_as_what_it_is(client, address, content, media_type):
    reply = client.get(address)
    assert reply.status_code == 200
    assert reply.text == content
    assert reply.headers["content-type"].split(";")[0] == media_type


def test_a_file_type_doesnt_depend_on_this_computers_settings(client, monkeypatch):
    """Windows keeps its own list, and Chrome won't run a script that's sent as plain text."""
    monkeypatch.setattr("mimetypes.guess_type", lambda *_args, **_values: ("text/plain", None))
    assert client.get("/assets/index-1a2b3c.js").headers["content-type"].startswith("text/javascript")


def test_the_page_is_checked_for_a_newer_version_and_assets_are_kept(client):
    assert client.get("/").headers["cache-control"] == "no-cache"
    assert client.get("/assets/from-an-older-build.js").headers["cache-control"] == "no-cache"
    assert "immutable" in client.get("/assets/index-1a2b3c.js").headers["cache-control"]


def test_a_head_request_gets_no_body(client):
    reply = client.head("/deals")
    assert reply.status_code == 200
    assert reply.text == ""


def test_the_api_still_answers(client):
    assert client.get("/api/meta").json() == {"from": "the API"}


@pytest.mark.parametrize("address", ["/api", "/api/", "/api/nothing", "/api/nothing/here", "/api%2Fnothing"])
@pytest.mark.parametrize("method", ["GET", "HEAD", "POST", "PATCH", "DELETE"])
def test_an_unknown_api_address_is_a_json_404(client, method, address):
    reply = client.request(method, address)
    assert reply.status_code == 404
    assert reply.headers["content-type"] == "application/json"
    if method != "HEAD":
        assert reply.json() == {"detail": "Not Found"}


def test_a_page_takes_no_changes(client):
    assert client.post("/deals", json={}).status_code == 404


@pytest.mark.parametrize(
    "path",
    [
        "/../secret.txt",
        "/assets/../../secret.txt",
        "/..\\secret.txt",
        "/assets\\..\\..\\secret.txt",
        "/%2e%2e/secret.txt",
        "//another-computer/share/secret.txt",
        "\\\\another-computer\\share\\secret.txt",
        "/secret.txt\x00.js",
    ],
)
def test_no_address_reaches_outside_the_build(app, path):
    reply = get_exactly(app, path)
    assert reply.status_code == 200
    assert reply.text == PAGE


@pytest.mark.parametrize("address", ["/%2e%2e/secret.txt", "/..%2fsecret.txt", "/..%5csecret.txt", "/%5c%5cpc%5cshare"])
def test_encoding_an_address_doesnt_help(client, address):
    assert SECRET not in client.get(address).text


def test_no_address_can_be_a_full_path_on_this_computer(app, built):
    secret = built.parent / "secret.txt"
    for path in (str(secret), secret.as_posix(), f"/{secret.as_posix()}"):
        assert get_exactly(app, path).text == PAGE


def test_a_file_added_after_starting_isnt_served(app, built):
    (built / "added-later.txt").write_text(SECRET)
    assert TestClient(app).get("/added-later.txt").text == PAGE


def test_without_a_build_it_stops_and_says_so(tmp_path):
    with pytest.raises(RuntimeError, match="isn't built"):
        pages.serve_pages(FastAPI(), tmp_path / "dist")
