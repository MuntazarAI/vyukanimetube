"""Google sign-in and per-user library storage (SQLite, standard library)."""

import hashlib
import json
import os
import secrets
import sqlite3
import time
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DB_PATH = Path(os.getenv("VYUK_USERS_DB", PROJECT_ROOT / "data" / "users.db"))
SESSION_TTL_SECONDS = 90 * 24 * 60 * 60  # long-lived sign-in, extended on use (sliding)


class AuthNotConfigured(RuntimeError):
    """Raised when GOOGLE_CLIENT_ID is not set."""


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            sub TEXT PRIMARY KEY,
            email TEXT NOT NULL,
            name TEXT NOT NULL,
            picture TEXT,
            created_at REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            sub TEXT NOT NULL REFERENCES users(sub),
            expires_at REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS library (
            sub TEXT PRIMARY KEY REFERENCES users(sub),
            payload TEXT NOT NULL,
            updated_at REAL NOT NULL
        );
        """
    )
    return connection


def verify_google_token(credential: str) -> dict:
    """Verify a Google ID token and return {sub, email, name, picture}."""
    client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        raise AuthNotConfigured("Google login is not configured")
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    info = id_token.verify_oauth2_token(credential, google_requests.Request(), client_id)
    sub = info.get("sub")
    email = info.get("email")
    if not sub or not email:
        raise ValueError("Google token missing subject or email")
    return {
        "sub": sub,
        "email": email,
        "name": info.get("name") or email.split("@")[0],
        "picture": info.get("picture"),
    }


def upsert_user(info: dict) -> None:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO users (sub, email, name, picture, created_at)
            VALUES (:sub, :email, :name, :picture, :now)
            ON CONFLICT(sub) DO UPDATE SET
                email = excluded.email,
                name = excluded.name,
                picture = excluded.picture
            """,
            {**info, "now": time.time()},
        )


def create_session(sub: str) -> str:
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    with _connect() as connection:
        connection.execute(
            "INSERT INTO sessions (token_hash, sub, expires_at) VALUES (?, ?, ?)",
            (token_hash, sub, time.time() + SESSION_TTL_SECONDS),
        )
    return token


def user_for_token(token: str) -> dict | None:
    if not token:
        return None
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.time()
    with _connect() as connection:
        row = connection.execute(
            """
            SELECT users.sub, users.email, users.name, users.picture, sessions.expires_at
            FROM sessions JOIN users ON users.sub = sessions.sub
            WHERE sessions.token_hash = ? AND sessions.expires_at > ?
            """,
            (token_hash, now),
        ).fetchone()
        if row and row["expires_at"] - now < SESSION_TTL_SECONDS // 2:
            # Sliding renewal: active sign-ins stay signed in indefinitely.
            connection.execute(
                "UPDATE sessions SET expires_at = ? WHERE token_hash = ?",
                (now + SESSION_TTL_SECONDS, token_hash),
            )
    if not row:
        return None
    user = dict(row)
    user.pop("expires_at", None)
    return user


def _empty_library() -> dict:
    return {"watchlist": [], "statuses": {}, "progress": {}, "preferences": {}}


def _clean_preferences(value) -> dict:
    if not isinstance(value, dict):
        return {}
    cleaned = {}
    for key, item in list(value.items())[:20]:
        if isinstance(key, str) and isinstance(item, (str, bool)) and len(key) <= 40 and len(str(item)) <= 80:
            cleaned[key] = item
    return cleaned


def get_library(sub: str) -> dict:
    with _connect() as connection:
        row = connection.execute("SELECT payload FROM library WHERE sub = ?", (sub,)).fetchone()
    if not row:
        return _empty_library()
    try:
        payload = json.loads(row["payload"])
    except (TypeError, json.JSONDecodeError):
        return _empty_library()
    library = _empty_library()
    if isinstance(payload, dict):
        if isinstance(payload.get("watchlist"), list):
            library["watchlist"] = [item for item in payload["watchlist"] if isinstance(item, str)][:2000]
        if isinstance(payload.get("statuses"), dict):
            library["statuses"] = payload["statuses"]
        if isinstance(payload.get("progress"), dict):
            library["progress"] = payload["progress"]
        library["preferences"] = _clean_preferences(payload.get("preferences"))
    return library


def save_library(sub: str, payload: dict) -> dict:
    library = _empty_library()
    watchlist = payload.get("watchlist")
    if isinstance(watchlist, list):
        library["watchlist"] = [item for item in watchlist if isinstance(item, str)][:2000]
    if isinstance(payload.get("statuses"), dict):
        library["statuses"] = payload["statuses"]
    if isinstance(payload.get("progress"), dict):
        library["progress"] = payload["progress"]
    library["preferences"] = _clean_preferences(payload.get("preferences"))
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO library (sub, payload, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(sub) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
            """,
            (sub, json.dumps(library), time.time()),
        )
    return library
