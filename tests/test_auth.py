import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app import auth, main


@pytest.fixture()
def user_db(tmp_path, monkeypatch):
    db_path = tmp_path / "users.db"
    monkeypatch.setattr(auth, "DB_PATH", db_path)
    return db_path


def test_user_session_and_library_roundtrip(user_db):
    info = {"sub": "google-1", "email": "fan@example.com", "name": "Fan", "picture": None}
    auth.upsert_user(info)
    token = auth.create_session("google-1")

    user = auth.user_for_token(token)
    assert user["email"] == "fan@example.com"
    assert token != ""
    assert auth.user_for_token("wrong-token") is None

    saved = auth.save_library("google-1", {
        "watchlist": ["anilist-1"],
        "statuses": {"anilist-1": "Watching"},
        "progress": {"ep-1": {"seconds": 10, "duration": 100}},
    })
    assert saved["watchlist"] == ["anilist-1"]
    loaded = auth.get_library("google-1")
    assert loaded["statuses"]["anilist-1"] == "Watching"
    assert loaded["progress"]["ep-1"]["seconds"] == 10


def test_library_endpoints_require_sign_in(user_db):
    auth.upsert_user({"sub": "google-2", "email": "a@example.com", "name": "A", "picture": None})
    token = auth.create_session("google-2")

    with pytest.raises(HTTPException) as missing:
        main.get_my_library(authorization=None)
    assert missing.value.status_code == 401

    response = main.get_my_library(authorization=f"Bearer {token}")
    assert response["user"]["email"] == "a@example.com"
    assert response["library"]["watchlist"] == []

    updated = main.put_my_library({"watchlist": ["anilist-9"]}, authorization=f"Bearer {token}")
    assert updated["library"]["watchlist"] == ["anilist-9"]


def test_google_login_requires_configuration(monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    with pytest.raises(HTTPException) as exc:
        main.google_login({"credential": "anything"})
    assert exc.value.status_code == 503


def test_google_login_validates_credential_presence():
    with pytest.raises(HTTPException) as exc:
        main.google_login({})
    assert exc.value.status_code == 400


def test_submit_watch_link_validates_and_stores(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "PROJECT_ROOT", tmp_path)

    with pytest.raises(HTTPException) as exc:
        main.submit_watch_link({"url": "https://example.com/not-youtube"})
    assert exc.value.status_code == 400

    record = main.submit_watch_link({"url": "https://www.youtube.com/watch?v=abcdefghijk&t=5"})
    assert record["video_id"] == "abcdefghijk"
    assert record["status"] == "pending_review"
    stored = (tmp_path / "data" / "submissions" / "watch_links.jsonl").read_text(encoding="utf-8")
    assert "abcdefghijk" in stored


def test_session_sliding_expiry(user_db):
    import sqlite3
    import time

    auth.upsert_user({"sub": "google-slide", "email": "slide@example.com", "name": "Slide", "picture": None})
    token = auth.create_session("google-slide")
    token_hash = auth.hashlib.sha256(token.encode("utf-8")).hexdigest()
    with sqlite3.connect(user_db) as connection:
        connection.execute(
            "UPDATE sessions SET expires_at = ? WHERE token_hash = ?",
            (time.time() + 3600, token_hash),
        )

    user = auth.user_for_token(token)
    assert user["email"] == "slide@example.com"

    with sqlite3.connect(user_db) as connection:
        expires_at = connection.execute(
            "SELECT expires_at FROM sessions WHERE token_hash = ?", (token_hash,)
        ).fetchone()[0]
    assert expires_at > time.time() + 80 * 24 * 60 * 60


def test_preferences_roundtrip(user_db):
    auth.upsert_user({"sub": "google-prefs", "email": "prefs@example.com", "name": "Prefs", "picture": None})
    saved = auth.save_library("google-prefs", {"preferences": {"subtitle": "hi", "audio": "ja", "bad": {"nested": 1}}})
    assert saved["preferences"] == {"subtitle": "hi", "audio": "ja"}
    assert auth.get_library("google-prefs")["preferences"] == {"subtitle": "hi", "audio": "ja"}
