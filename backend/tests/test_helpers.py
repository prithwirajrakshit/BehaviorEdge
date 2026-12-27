"""Shared test environment bootstrap and helpers for BehaviourEdge backend tests.

Sets isolated SQLite and test environment variables before importing the FastAPI app
so tests never touch production/Supabase databases.
"""

import os
import tempfile
import atexit
from datetime import datetime, timedelta
from jose import jwt

_TEMP_DB_DIR = tempfile.mkdtemp(prefix="behavioredge_test_")
_TEMP_DB_PATH = os.path.join(_TEMP_DB_DIR, "test.db")

os.environ["DATABASE_URL"] = f"sqlite:///{_TEMP_DB_PATH}"
os.environ["ENV"] = "test"
os.environ["SECRET_KEY"] = "test-secret-key-for-unit-tests"
os.environ["SUPABASE_JWT_SECRET"] = "test-supabase-jwt-secret-for-unit-tests"
os.environ["REDIS_URL"] = "redis://localhost:6399/0"  # unused port -> in-memory fallback

import sys
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from database import Base, engine, SessionLocal  # noqa: E402
import main  # noqa: E402


def _cleanup_temp_db():
    try:
        engine.dispose()
        if os.path.exists(_TEMP_DB_PATH):
            os.remove(_TEMP_DB_PATH)
        if os.path.isdir(_TEMP_DB_DIR):
            os.rmdir(_TEMP_DB_DIR)
    except OSError:
        pass


atexit.register(_cleanup_temp_db)


def reset_database():
    """Drop and recreate all SQLAlchemy tables for clean test isolation."""
    from redis_client import in_memory_limits, in_memory_lockouts
    in_memory_limits.clear()
    in_memory_lockouts.clear()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


def get_test_client() -> TestClient:
    return TestClient(main.app)


def make_supabase_token(sub: str, email: str, username: str = None) -> str:
    """Create a valid HS256 JWT matching decode_supabase_token expectations."""
    payload = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "exp": datetime.utcnow() + timedelta(hours=1),
    }
    if username:
        payload["user_metadata"] = {"username": username}
    return jwt.encode(payload, os.environ["SUPABASE_JWT_SECRET"], algorithm="HS256")


def auth_headers(sub: str = "supa-uuid-1", email: str = "trader@example.com", username: str = None) -> dict:
    token = make_supabase_token(sub=sub, email=email, username=username)
    return {"Authorization": f"Bearer {token}"}
