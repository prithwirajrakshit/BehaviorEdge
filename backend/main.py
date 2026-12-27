import os
import secrets
import sys
import time
from typing import Optional, Tuple
import redis
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy import inspect, text

# Add current directory to path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from database import engine, Base
from dependencies import get_client_ip
from logging_config import setup_logging, log_system_error, logger
from routers import auth, trades, profile, coach, dashboard, rules, journal_trades, journal_elements

# Initialize structured JSON logging
setup_logging()

# Synchronize Database schema
Base.metadata.create_all(bind=engine)

# Programmatic startup migrations to keep production schema synchronized across PostgreSQL and SQLite
_column_migrations = [
    ("users", "full_name", "VARCHAR"),
    ("users", "bio", "TEXT"),
    ("users", "avatar_url", "VARCHAR"),
    ("users", "location", "VARCHAR"),
    ("users", "website", "VARCHAR"),
    ("users", "twitter", "VARCHAR"),
    ("users", "experience_level", "VARCHAR DEFAULT 'Intermediate'"),
    ("users", "otp_code", "VARCHAR(6)"),
    ("users", "otp_expires_at", "TIMESTAMP"),
    ("users", "otp_attempts", "INTEGER DEFAULT 0"),
    ("users", "supabase_id", "VARCHAR"),
    ("rules", "category", "VARCHAR DEFAULT 'General'"),
    ("rules", "is_active", "BOOLEAN DEFAULT TRUE"),
    ("rules", "times_checked", "INTEGER DEFAULT 0"),
    ("rules", "times_broken", "INTEGER DEFAULT 0"),
    ("rules", "created_at", "TIMESTAMP DEFAULT CURRENT_TIMESTAMP"),
    ("journal_trades", "emotion_before", "VARCHAR DEFAULT 'Neutral'"),
    ("journal_trades", "emotion_after", "VARCHAR DEFAULT 'Neutral'"),
    ("trades", "journal_trade_id", "INTEGER"),
    ("journal_weekly_goals", "goal_text", "TEXT DEFAULT ''"),
    ("journal_weekly_goals", "actual_pnl", "DOUBLE PRECISION DEFAULT 0.0"),
    ("journal_weekly_goals", "status", "VARCHAR DEFAULT 'Pending'"),
    ("journal_weekly_goals", "lessons", "TEXT DEFAULT ''"),
    ("journal_weekly_goals", "adjustments", "TEXT DEFAULT ''"),
]
inspector = inspect(engine)
existing_columns_by_table = {}
with engine.connect() as conn:
    for table_name, col_name, col_def in _column_migrations:
        if table_name not in existing_columns_by_table:
            try:
                existing_columns_by_table[table_name] = {
                    col["name"] for col in inspector.get_columns(table_name)
                }
            except Exception:
                existing_columns_by_table[table_name] = set()
        if col_name in existing_columns_by_table[table_name]:
            continue
        sql = f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def};"
        try:
            conn.execute(text(sql))
            conn.commit()
            existing_columns_by_table[table_name].add(col_name)
        except Exception as e:
            logger.warning(f"Startup migration warning: {sql} -> {e}")

app = FastAPI(
    title="BehaviorEdge API",
    description="AI-Based Behavioral Risk Regulation Platform for Traders",
    version="1.0.0"
)

# CORS lockdown based on environment
ENV = os.getenv("ENV", "production")
if ENV == "production":
    allow_origins = [
        "https://behavior-edge.vercel.app"
    ]
    allow_origin_regex = None
else:
    allow_origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ]
    allow_origin_regex = r"https://.*\.vercel\.app"

app.add_middleware(GZipMiddleware, minimum_size=500)

# Connect to Redis for rate-limiting
from redis_client import redis_client, in_memory_limits, prune_in_memory_security_state

AUTH_RATE_LIMIT = 10
COACH_RATE_LIMIT = 15
RATE_LIMIT_WINDOW_SECONDS = 60
AUTH_RATE_LIMITED_PATHS = {
    "/auth/login",
    "/auth/signup",
    "/auth/forgot-password",
    "/auth/verify-otp",
    "/auth/reset-password",
}
COACH_RATE_LIMITED_PATHS = {
    "/coach/chat",
    "/coach/voice",
    "/coach/pre-trade",
}


def _resolve_rate_limit_rule(method: str, path: str) -> Optional[Tuple[str, int, str]]:
    """Return (bucket, max_requests_per_minute, detail_message) if the request is rate-limited."""
    if method == "OPTIONS":
        return None
    if path in AUTH_RATE_LIMITED_PATHS:
        return path, AUTH_RATE_LIMIT, "Too many requests. Please try again later."
    if path.startswith("/auth/email-by-username/"):
        return "email-lookup", AUTH_RATE_LIMIT, "Too many requests. Please try again later."
    if method == "POST" and path in COACH_RATE_LIMITED_PATHS:
        return "ai-coach", COACH_RATE_LIMIT, "Too many AI coach requests. Please wait a minute before trying again."
    return None


def _exceeded_rate_limit(bucket: str, client_ip: str, limit: int, current_time: float) -> bool:
    """Record a request in the sliding window and report whether the caller exceeded the limit."""
    if redis_client:
        key = f"rate_limit:{bucket}:{client_ip}"
        member = f"{current_time}:{secrets.token_hex(4)}"
        pipeline = redis_client.pipeline()
        pipeline.zadd(key, {member: current_time})
        pipeline.zremrangebyscore(key, 0, current_time - RATE_LIMIT_WINDOW_SECONDS)
        pipeline.zcard(key)
        pipeline.expire(key, RATE_LIMIT_WINDOW_SECONDS)
        _, _, request_count, _ = pipeline.execute()
        return request_count > limit

    if len(in_memory_limits) > 256:
        prune_in_memory_security_state(current_time)
    mem_key = f"{bucket}:{client_ip}"
    recent = [
        t for t in in_memory_limits.get(mem_key, [])
        if t > current_time - RATE_LIMIT_WINDOW_SECONDS
    ]
    recent.append(current_time)
    in_memory_limits[mem_key] = recent
    return len(recent) > limit


# Global security middleware for rate limiting auth and AI coach endpoints
@app.middleware("http")
async def security_middleware(request: Request, call_next):
    rule = _resolve_rate_limit_rule(request.method, request.url.path)
    if rule:
        bucket, limit, detail = rule
        client_ip = get_client_ip(request)
        if _exceeded_rate_limit(bucket, client_ip, limit, time.time()):
            return JSONResponse(
                status_code=429,
                content={"detail": detail},
                headers={"Retry-After": str(RATE_LIMIT_WINDOW_SECONDS)},
            )

    return await call_next(request)


# Register CORS outermost so even 429 rate-limit responses include CORS headers
app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_origin_regex=allow_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Custom Global Exception Handlers (no stack traces leaked to client)
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    log_system_error(str(exc), request.url.path, get_client_ip(request))
    return JSONResponse(
        status_code=422,
        content={"detail": "Validation error. Please verify your inputs."}
    )

@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
    log_system_error(str(exc), request.url.path, get_client_ip(request), exc_info=exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "A database error occurred. The incident has been logged."}
    )

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    log_system_error(str(exc), request.url.path, get_client_ip(request), exc_info=exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please contact support."}
    )

# Routers integration
app.include_router(auth.router)
app.include_router(trades.router)
app.include_router(profile.router)
app.include_router(coach.router)
app.include_router(dashboard.router)
app.include_router(rules.router)
app.include_router(journal_trades.router, prefix="/api")
app.include_router(journal_elements.router, prefix="/api")

@app.get("/")
def root():
    return {"message": "BehaviorEdge API is running"}
