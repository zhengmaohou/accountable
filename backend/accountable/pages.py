"""Serves the built frontend beside the API, outside local mode.

FastAPI and Starlette can both serve a folder, but they turn each address into
a path and look for it. On Windows such a path can name another computer. Here
an address is only ever looked up in a list made when the app starts.
"""

from mimetypes import MimeTypes
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from starlette.types import Receive, Scope, Send

from accountable import settings

BUILT_FRONTEND = settings.ROOT / "frontend" / "dist"

# Python's own list. The usual guess_type also reads the computer's settings,
# and on Windows those can call a script plain text, which Chrome won't run.
_MEDIA_TYPES = MimeTypes()


def serve_pages(app: FastAPI, folder: Path = BUILT_FRONTEND) -> None:
    """Answers any address the app has no route for with a built file, or with the page itself."""
    page = folder / "index.html"
    if not page.is_file():
        raise RuntimeError("The frontend isn't built. Run npm start, which builds it first.")
    files = {f"/{path.relative_to(folder).as_posix()}": path for path in folder.rglob("*") if path.is_file()}
    not_found = app.router.default

    async def built_file_or_page(scope: Scope, receive: Receive, send: Send) -> None:
        if not _asks_for_a_page(scope):
            await not_found(scope, receive, send)
            return
        file = files.get(scope["path"], page)
        # Vite puts a new name on an asset whenever it changes. Nothing else is safe to keep.
        named_by_vite = file.is_relative_to(folder / "assets")
        caching = "public, max-age=31536000, immutable" if named_by_vite else "no-cache"
        media_type = _MEDIA_TYPES.guess_type(file.name)[0] or "application/octet-stream"
        await FileResponse(file, media_type=media_type, headers={"Cache-Control": caching})(scope, receive, send)

    app.router.default = built_file_or_page


def _asks_for_a_page(scope: Scope) -> bool:
    if scope["type"] != "http" or scope["method"] not in ("GET", "HEAD"):
        return False
    return scope["path"] != "/api" and not scope["path"].startswith("/api/")
