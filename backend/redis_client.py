import os
import redis
import logging

logger = logging.getLogger("behavioredge.redis")

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
try:
    redis_client = redis.from_url(
        REDIS_URL,
        decode_responses=True,
        socket_connect_timeout=1,
        socket_timeout=1,
    )
    redis_client.ping()
except Exception:
    redis_client = None
    logger.warning("Redis client could not connect. Using local in-memory fallback storage.")

# Shared in-memory fallback limits for rate-limiting and lockouts
in_memory_limits = {}  # {key: [timestamps]}
in_memory_lockouts = {} # {key: {"attempts": int, "lock_until": float}}


def prune_in_memory_security_state(now: float) -> None:
    """Evict expired entries from in-memory rate limits and lockouts to bound memory."""
    expired_limits = [k for k, ts in in_memory_limits.items() if not any(t > now - 60 for t in ts)]
    for k in expired_limits:
        del in_memory_limits[k]

    expired_locks = [
        k for k, v in in_memory_lockouts.items()
        if v.get("lock_until", 0) <= now and v.get("attempts", 0) == 0
    ]
    for k in expired_locks:
        del in_memory_lockouts[k]
