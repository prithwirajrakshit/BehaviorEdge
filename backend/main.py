import os
import sys
import time
import redis
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy import inspect, text

# Add current directory to path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from database import engine, Base
from dependencies import get_client_ip
from logging_config import setup_logging, log_system_error, logger
from routers import auth, trades, profile, coach, dashboard, rules, journal_trades, journal_elements, webhooks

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
    ("users", "subscription_tier", "VARCHAR DEFAULT 'free'"),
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

os.makedirs("avatars", exist_ok=True)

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

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_origin_regex=allow_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Connect to Redis for rate-limiting
from redis_client import redis_client, in_memory_limits, in_memory_lockouts

# Global security middleware for rate limiting and lockouts
@app.middleware("http")
async def security_middleware(request: Request, call_next):
    client_ip = get_client_ip(request)
    path = request.url.path
    current_time = time.time()
    
    # 1. Rate Limiting for /auth/login and /auth/signup (10 requests per IP per minute)
    if path in ["/auth/login", "/auth/signup"]:
        if redis_client:
            # Redis-backed rate limiter
            key = f"rate_limit:{client_ip}"
            pipeline = redis_client.pipeline()
            pipeline.zadd(key, {str(current_time): current_time})
            pipeline.zremrangebyscore(key, 0, current_time - 60)
            pipeline.zcard(key)
            pipeline.expire(key, 60)
            _, _, request_count, _ = pipeline.execute()
            
            if request_count > 10:
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too many requests. Please try again later."}
                )
        else:
            # In-memory rate limiter fallback
            if client_ip not in in_memory_limits:
                in_memory_limits[client_ip] = []
            # Clean old timestamps (older than 60s)
            in_memory_limits[client_ip] = [t for t in in_memory_limits[client_ip] if t > current_time - 60]
            in_memory_limits[client_ip].append(current_time)
            
            if len(in_memory_limits[client_ip]) > 10:
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too many requests. Please try again later."}
                )

    # 2. Account Lockout Middleware (15-minute freeze after 5 failed login attempts)
    if path == "/auth/login":
        lock_key = f"lockout:ip:{client_ip}"
        if redis_client:
            is_locked = redis_client.get(lock_key)
            if is_locked:
                return JSONResponse(
                    status_code=423,
                    content={"detail": "Account locked due to consecutive failed login attempts. Please try again in 15 minutes."}
                )
        else:
            lock_info = in_memory_lockouts.get(client_ip, {})
            lock_until = lock_info.get("lock_until", 0)
            if current_time < lock_until:
                return JSONResponse(
                    status_code=423,
                    content={"detail": "Account locked due to consecutive failed login attempts. Please try again in 15 minutes."}
                )

    response = await call_next(request)
    return response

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
app.mount("/avatars", StaticFiles(directory="avatars"), name="avatars")
app.include_router(auth.router)
app.include_router(trades.router)
app.include_router(profile.router)
app.include_router(coach.router)
app.include_router(dashboard.router)
app.include_router(rules.router)
app.include_router(journal_trades.router, prefix="/api")
app.include_router(journal_elements.router, prefix="/api")
app.include_router(webhooks.router)

@app.get("/")
def root():
    return {"message": "BehaviorEdge API is running"}
