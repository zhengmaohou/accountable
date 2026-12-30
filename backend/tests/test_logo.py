"""The company's logo (B20): the one file the app takes from a person, kept with the settings."""

import base64
import hashlib
import io
import re
import struct
import zlib
from datetime import datetime

import pytest
from accountable import db
from accountable.company import documents, logo
from accountable.company.tables import company_settings
from accountable.users import TEAMMATES
from PIL import Image
from sqlalchemy import event, select

SETTINGS = "/api/settings"
LOGO = "/api/settings/logo"
ALEX, DANA = TEAMMATES[0], TEAMMATES[1]

NOT_A_PICTURE = "Choose a PNG or JPEG image"
TOO_BIG = "Keep the logo to 1 MB or less"
TOO_MANY_PIXELS = "Keep the logo to 2,000 pixels on each side or less"
ONE_MB = 1_048_576


def picture(kind: str, size: tuple[int, int] = (40, 20), mode: str = "RGB") -> bytes:
    file = io.BytesIO()
    Image.new(mode, size, "#3B4CCA").save(file, format=kind)
    return file.getvalue()


PNG = picture("PNG")
JPEG = picture("JPEG")


def as_text(data: bytes) -> str:
    return base64.b64encode(data).decode()


def chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def png_claiming(width: int, height: int) -> bytes:
    """A few dozen bytes that say they're a picture this size, which would take gigabytes to unpack."""
    header = struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(b"\0")) + chunk(b"IEND", b"")


def fingerprint(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:16]


def stored() -> dict:
    with db.reading() as conn:
        row = conn.execute(select(company_settings)).one()
    return {"logo": row.logo, "logo_type": row.logo_type, "logo_fingerprint": row.logo_fingerprint}


NO_LOGO = {"logo": None, "logo_type": None, "logo_fingerprint": None}


@pytest.fixture
def named(api):
    assert api.patch(SETTINGS, json={"company_name": "Plainsong Systems"}).status_code == 200
    return api


def save_logo(api, data: bytes) -> dict:
    reply = api.patch(SETTINGS, json={"logo": {"data": as_text(data)}})
    assert reply.status_code == 200, reply.text
    return reply.json()


def refusal(api, sent) -> dict[str, str]:
    reply = api.patch(SETTINGS, json={"logo": sent})
    assert reply.status_code == 422, reply.text
    return reply.json()["fields"]


@pytest.mark.parametrize("data, kind", [(PNG, "image/png"), (JPEG, "image/jpeg")], ids=["png", "jpeg"])
def test_a_png_and_a_jpeg_are_kept_as_sent_with_the_type_from_the_bytes(named, data, kind):
    settings = save_logo(named, data)
    assert settings["logo"] == {"type": kind, "fingerprint": fingerprint(data)}
    assert stored() == {"logo": data, "logo_type": kind, "logo_fingerprint": fingerprint(data)}
    assert named.get(SETTINGS).json()["logo"] == settings["logo"]


@pytest.mark.parametrize("data, kind", [(PNG, "image/png"), (JPEG, "image/jpeg")], ids=["png", "jpeg"])
def test_the_logo_is_sent_back_whole_as_the_type_it_was_found_to_be(named, data, kind):
    save_logo(named, data)
    reply = named.get(LOGO)
    assert reply.status_code == 200
    assert reply.content == data
    assert reply.headers["content-type"] == kind
    assert reply.headers["x-content-type-options"] == "nosniff"


def sent_back(api) -> Image.Image:
    """The saved logo as the route sends it, read as a picture."""
    reply = api.get(LOGO)
    assert reply.status_code == 200, reply.text
    opened = Image.open(io.BytesIO(reply.content))
    opened.load()
    return opened


RED, WHITE = (200, 30, 30), (255, 255, 255)
CAMERA_MAKER = 0x010F
"""An EXIF tag for who made the camera, standing for everything else a photo says about itself."""
TURN_A_QUARTER = 6
"""The EXIF orientation that says: show this turned a quarter of the way round, clockwise."""


def lying_on_its_side(kind: str) -> bytes:
    """A picture stored 200 wide and 100 tall, red on the left, whose EXIF data says it's shown turned,
    which puts the red at the top of a picture 100 wide and 200 tall. Phones save photos this way."""
    stored = Image.new("RGB", (200, 100), WHITE)
    stored.paste(RED, (0, 0, 100, 100))
    exif = Image.Exif()
    exif[logo.ORIENTATION] = TURN_A_QUARTER
    exif[CAMERA_MAKER] = "A phone that says where it was"
    file = io.BytesIO()
    stored.save(file, format=kind, exif=exif, quality=95)
    return file.getvalue()


def is_colored(picture: Image.Image, place: tuple[int, int], wanted: tuple[int, int, int]) -> bool:
    """Whether the picture is this color there, or close to it: a JPEG doesn't keep a color exactly."""
    color = picture.convert("RGB").getpixel(place)
    assert isinstance(color, tuple)
    return all(abs(got - want) <= 12 for got, want in zip(color, wanted, strict=True))


@pytest.mark.parametrize("kind, type_", [("JPEG", "image/jpeg"), ("PNG", "image/png")], ids=["jpeg", "png"])
def test_a_picture_its_exif_data_turns_is_saved_upright_so_a_pdf_draws_it_as_a_browser_shows_it(named, kind, type_):
    sent = lying_on_its_side(kind)

    saved = save_logo(named, sent)["logo"]

    kept = sent_back(named)
    assert (kept.format, kept.size) == (kind, (100, 200))
    # None of its EXIF data is kept: not the turn, which is now in the picture, nor what else a photo carries.
    assert dict(kept.getexif()) == {}
    assert is_colored(kept, (50, 50), RED) and is_colored(kept, (50, 150), WHITE)
    # The fingerprint is of what's kept, which is what every page and PDF then reads.
    assert saved == {"type": type_, "fingerprint": fingerprint(stored()["logo"])}
    assert stored()["logo"] != sent


def test_a_picture_whose_exif_data_cant_be_read_is_kept_as_sent(named):
    # Its EXIF chunk is junk, which says nothing about how it's shown. Such a file has always been accepted.
    damaged = PNG[:33] + chunk(b"eXIf", b"junkjunk") + PNG[33:]
    assert save_logo(named, damaged)["logo"] == {"type": "image/png", "fingerprint": fingerprint(damaged)}
    assert stored()["logo"] == damaged


def test_a_picture_that_cant_be_written_again_upright_is_refused_with_the_usual_message(named, monkeypatch):
    def fails(_picture):
        raise SyntaxError("not a TIFF file")

    monkeypatch.setattr(logo.ImageOps, "exif_transpose", fails)
    assert refusal(named, {"data": as_text(lying_on_its_side("JPEG"))}) == {"logo": NOT_A_PICTURE}
    assert stored() == NO_LOGO


def test_a_picture_its_exif_data_leaves_alone_is_kept_as_sent(named):
    upright = io.BytesIO()
    exif = Image.Exif()
    exif[logo.ORIENTATION] = 1
    Image.new("RGB", (40, 20), RED).save(upright, format="JPEG", exif=exif)
    save_logo(named, upright.getvalue())
    assert stored()["logo"] == upright.getvalue()


def test_a_jpeg_holding_several_pictures_as_cameras_write_is_kept_as_its_first_alone(named):
    first, second = Image.new("RGB", (64, 48), RED), Image.new("RGB", (64, 48), WHITE)
    file = io.BytesIO()
    first.save(file, format="MPO", save_all=True, append_images=[second])

    saved = save_logo(named, file.getvalue())["logo"]

    kept = sent_back(named)
    assert (saved["type"], kept.format, kept.size) == ("image/jpeg", "JPEG", (64, 48))
    assert getattr(kept, "n_frames", 1) == 1
    assert is_colored(kept, (32, 24), RED)
    assert len(stored()["logo"]) < len(file.getvalue())


def test_saving_the_same_turned_picture_again_isnt_a_change(named, sign_in_as):
    by_alex = save_logo(named, lying_on_its_side("JPEG"))
    by_dana = save_logo(sign_in_as(DANA.id), lying_on_its_side("JPEG"))
    assert (by_dana["logo"], by_dana["updated_by"]) == (by_alex["logo"], {"id": ALEX.id, "name": ALEX.name})


def test_with_no_logo_there_is_nothing_to_send(named):
    assert named.get(SETTINGS).json()["logo"] is None
    reply = named.get(LOGO)
    assert (reply.status_code, reply.json()) == (404, {"detail": "There's no logo."})


NOT_PICTURES = {
    "a text file named logo.png": b"Just some text, renamed.",
    "an SVG named logo.png": b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    "a page named logo.png": b"<!doctype html><html><body><script>alert(1)</script></body></html>",
    "a GIF": picture("GIF"),
    "a BMP": picture("BMP"),
    "a PNG cut short": PNG[: len(PNG) // 2],
    "a PNG's first bytes alone": PNG[:8],
    "a JPEG cut short": JPEG[: len(JPEG) // 2],
    "nothing": b"",
}


@pytest.mark.parametrize("name", NOT_PICTURES)
def test_a_file_that_isnt_a_png_or_a_jpeg_is_refused_whatever_its_name(named, name):
    assert refusal(named, {"data": as_text(NOT_PICTURES[name])}) == {"logo": NOT_A_PICTURE}
    assert stored() == NO_LOGO


@pytest.mark.parametrize(
    "text",
    ["not base64 at all!", f"data:image/png;base64,{as_text(PNG)}", as_text(PNG)[:-3], f" {as_text(PNG)} ", "é"],
    ids=["other characters", "a data address", "cut short", "spaces", "an accented letter"],
)
def test_text_that_isnt_base64_is_refused(named, text):
    assert refusal(named, {"data": text}) == {"logo": NOT_A_PICTURE}
    assert stored() == NO_LOGO


@pytest.mark.parametrize(
    "sent", ["text", 5, True, [], {}, {"data": 5}, {"data": None}, {"file": as_text(PNG)}], ids=str
)
def test_a_logo_of_the_wrong_shape_is_refused(named, sent):
    assert refusal(named, sent) == {"logo": NOT_A_PICTURE}
    assert stored() == NO_LOGO


def test_a_logo_of_exactly_1_mb_is_kept(named):
    data = PNG + b"\0" * (ONE_MB - len(PNG))
    assert len(data) == ONE_MB
    assert save_logo(named, data)["logo"]["type"] == "image/png"
    assert stored()["logo"] == data


def test_a_logo_a_byte_over_1_mb_is_refused(named):
    data = PNG + b"\0" * (ONE_MB - len(PNG) + 1)
    assert refusal(named, {"data": as_text(data)}) == {"logo": TOO_BIG}
    assert stored() == NO_LOGO


def test_text_longer_than_1_mb_encodes_to_is_refused(named):
    assert refusal(named, {"data": "A" * (logo.MAX_TEXT + 4)}) == {"logo": TOO_BIG}
    assert stored() == NO_LOGO


def test_text_that_long_is_refused_before_its_decoded(monkeypatch):
    def never(*_args, **_kwargs):
        raise AssertionError("decoded")

    monkeypatch.setattr(base64, "b64decode", never)
    with pytest.raises(ValueError, match=TOO_BIG):
        logo.read("A" * (logo.MAX_TEXT + 4))


def test_the_longest_text_allowed_is_what_1_mb_encodes_to():
    assert logo.MAX_TEXT == len(as_text(b"\0" * ONE_MB)) == 1_398_104


def test_a_logo_of_2000_pixels_a_side_is_kept(named):
    assert save_logo(named, picture("PNG", (2000, 1)))["logo"]["type"] == "image/png"
    assert save_logo(named, picture("PNG", (1, 2000)))["logo"]["type"] == "image/png"


@pytest.mark.parametrize("size", [(2001, 1), (1, 2001)], ids=["too wide", "too tall"])
def test_a_logo_over_2000_pixels_a_side_is_refused(named, size):
    assert refusal(named, {"data": as_text(picture("PNG", size))}) == {"logo": TOO_MANY_PIXELS}
    assert stored() == NO_LOGO


@pytest.mark.parametrize("side", [10_000, 60_000], ids=str)
def test_a_small_file_of_a_huge_picture_is_refused_by_its_size_before_its_unpacked(named, monkeypatch, side):
    def never(*_args, **_kwargs):
        raise AssertionError("unpacked")

    monkeypatch.setattr(Image.Image, "load", never)
    small = png_claiming(side, side)
    assert len(small) < 100
    assert refusal(named, {"data": as_text(small)}) == {"logo": TOO_MANY_PIXELS}
    assert stored() == NO_LOGO


def test_a_picture_with_see_through_parts_is_kept(named):
    data = picture("PNG", mode="RGBA")
    assert save_logo(named, data)["logo"] == {"type": "image/png", "fingerprint": fingerprint(data)}


def test_removing_the_logo_takes_it_away(named):
    save_logo(named, PNG)
    reply = named.patch(SETTINGS, json={"logo": None})
    assert reply.json()["logo"] is None
    assert stored() == NO_LOGO
    assert named.get(LOGO).status_code == 404


def test_a_save_that_doesnt_send_a_logo_leaves_it_alone(named):
    kept = save_logo(named, PNG)["logo"]
    assert named.patch(SETTINGS, json={"tax_label": "VAT"}).json()["logo"] == kept
    assert stored()["logo"] == PNG


def test_a_new_logo_replaces_the_old_one(named):
    save_logo(named, PNG)
    assert save_logo(named, JPEG)["logo"] == {"type": "image/jpeg", "fingerprint": fingerprint(JPEG)}
    assert named.get(LOGO).content == JPEG


def test_saving_a_logo_records_who_and_the_same_logo_again_isnt_a_change(named, sign_in_as, local_app):
    by_alex = save_logo(named, PNG)
    local_app.dependency_overrides[db.utc_now] = lambda: datetime(2026, 11, 2, 9, 30)
    by_dana = save_logo(sign_in_as(DANA.id), PNG)
    assert by_dana["updated_by"] == by_alex["updated_by"] == {"id": ALEX.id, "name": ALEX.name}
    assert by_dana["updated_at"] == by_alex["updated_at"]

    assert save_logo(named, JPEG)["updated_by"] == {"id": DANA.id, "name": DANA.name}


def test_removing_a_logo_that_isnt_there_isnt_a_change(named, sign_in_as):
    reply = sign_in_as(DANA.id).patch(SETTINGS, json={"logo": None})
    assert reply.json()["updated_by"] == {"id": ALEX.id, "name": ALEX.name}


def test_a_bad_logo_sent_with_other_settings_saves_none_of_them(named):
    reply = named.patch(SETTINGS, json={"tax_label": "VAT", "logo": {"data": as_text(b"text")}})
    assert reply.json()["fields"] == {"logo": NOT_A_PICTURE}
    assert named.get(SETTINGS).json()["tax_label"] == "Sales tax"


READS_THE_BYTES = re.compile(r"company_settings\.logo\b(?!_)")


@pytest.fixture
def statements():
    """Every statement sent to the database while the test runs."""
    seen: list[str] = []

    def note(_conn, _cursor, statement, *_rest):
        seen.append(statement)

    event.listen(db.engine(), "before_cursor_execute", note)
    yield seen
    event.remove(db.engine(), "before_cursor_execute", note)


def test_no_read_of_the_settings_selects_the_logos_bytes(named, statements):
    save_logo(named, PNG)
    statements.clear()

    named.get(SETTINGS)
    named.patch(SETTINGS, json={"tax_label": "VAT"})
    with db.reading() as conn:
        settings = documents.current_settings(conn)

    assert any("company_settings" in statement for statement in statements)
    assert [statement for statement in statements if READS_THE_BYTES.search(statement)] == []
    assert "logo" not in settings._mapping
    assert (settings.logo_type, settings.logo_fingerprint) == ("image/png", fingerprint(PNG))


def test_the_logo_is_read_for_the_areas_that_draw_it(named):
    with db.reading() as conn:
        assert documents.logo(conn) is None
    save_logo(named, JPEG)
    with db.reading() as conn:
        assert documents.logo(conn) == logo.Logo(data=JPEG, type="image/jpeg")
