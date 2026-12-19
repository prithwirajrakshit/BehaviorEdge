import logging
import os
import secrets
import time
import httpx
from fastapi import Depends, HTTPException, Path, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from jose import jwt
from database import get_db
from models import User, Rule

security = HTTPBearer()
logger = logging.getLogger("behavioredge.auth")

SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET")
SUPABASE_URL = os.getenv("SUPABASE_URL", "https://ltipnuvqntfgoixdahgy.supabase.co")
LOCAL_SECRET_KEY = os.getenv("SECRET_KEY")
if not LOCAL_SECRET_KEY:
    if os.getenv("ENV", "production") == "production":
        raise RuntimeError("SECRET_KEY environment variable must be set in production")
    LOCAL_SECRET_KEY = secrets.token_urlsafe(32)

JWKS_CACHE = None
JWKS_LAST_FETCH = 0

DEFAULT_TRADING_RULES = [
    ("Only trade during my planned session", "Session Rules"),
    ("Never move stop loss against my position", "Risk Rules"),
    ("Wait for market structure shift confirmation before entry", "Entry Rules"),
    ("Never risk more than 1% per trade", "Risk Rules"),
    ("Do not trade after 2 consecutive losses in one session", "Mindset Rules"),
    ("Only take trades with minimum 3 confluences", "Entry Rules"),
    ("Always have a clear target before entering", "Exit Rules"),
    ("Do not trade during high-impact news events", "Session Rules"),
]


def get_client_ip(request: Request) -> str:
    """Extract client IP using the rightmost proxy-appended X-Forwarded-For entry to prevent spoofing."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        parts = [p.strip() for p in forwarded.split(",") if p.strip()]
        if parts:
            return parts[-1]
    return request.client.host if request.client else "unknown"


def seed_default_rules(db: Session, user_id: int) -> None:
    """Seed the standard onboarding trading rules for a newly created user."""
    for text, cat in DEFAULT_TRADING_RULES:
        db.add(Rule(user_id=user_id, rule_text=text, category=cat, is_active=True))
    db.commit()


def sync_supabase_password(supabase_id: str, new_password: str, email: str = "") -> None:
    """Sync password updates to Supabase Auth when the service role key is configured."""
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not supabase_id or not service_role_key:
        return
    try:
        admin_url = f"{SUPABASE_URL.rstrip('/')}/auth/v1/admin/users/{supabase_id}"
        headers = {
            "apikey": service_role_key,
            "Authorization": f"Bearer {service_role_key}",
            "Content-Type": "application/json",
        }
        r = httpx.put(admin_url, headers=headers, json={"password": new_password}, timeout=5.0)
        if r.status_code != 200:
            logger.error(f"Failed to update password in Supabase Auth: {r.status_code} - {r.text}")
        else:
            logger.info(f"Successfully updated password in Supabase Auth for user {email or supabase_id}")
    except Exception as e:
        logger.error(f"Error calling Supabase Admin API to update password: {e}")


def decode_supabase_token(token: str) -> dict:
    global JWKS_CACHE, JWKS_LAST_FETCH
    
    try:
        headers = jwt.get_unverified_header(token)
        token_alg = headers.get("alg")
    except Exception as e:
        raise Exception(f"Invalid token format: {str(e)}")

    # If it is a symmetric HS256 token, decode only when SUPABASE_JWT_SECRET is explicitly configured
    if token_alg == "HS256":
        if not SUPABASE_JWT_SECRET:
            raise Exception("SUPABASE_JWT_SECRET is not configured for HS256 verification")
        return jwt.decode(token, SUPABASE_JWT_SECRET, algorithms=["HS256"], audience="authenticated")

    # 1. Try decoding with JWKs (supports ES256, RS256, etc.)
    try:
        current_time = time.time()
        if not JWKS_CACHE or (current_time - JWKS_LAST_FETCH > 1800): # cache for 30 mins
            jwks_url = f"{SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
            supabase_anon = os.getenv("SUPABASE_ANON_KEY", token)
            req_headers = {"apikey": supabase_anon}
            r = httpx.get(jwks_url, headers=req_headers, timeout=5.0)
            if r.status_code == 200:
                JWKS_CACHE = r.json()
                JWKS_LAST_FETCH = current_time
            else:
                # Fallback to fetch without headers since /.well-known/jwks.json is public
                r = httpx.get(jwks_url, timeout=5.0)
                if r.status_code == 200:
                    JWKS_CACHE = r.json()
                    JWKS_LAST_FETCH = current_time
        
        if JWKS_CACHE:
            kid = headers.get("kid")
            
            # Find the matching key in the JWKS keys list
            matching_key = None
            for key in JWKS_CACHE.get("keys", []):
                if key.get("kid") == kid:
                    matching_key = key
                    break
            
            if matching_key:
                alg = matching_key.get("alg", token_alg)
                return jwt.decode(token, matching_key, algorithms=[alg], audience="authenticated")
            else:
                raise Exception(f"No matching key found in JWKS for kid: {kid}")
        else:
            raise Exception("JWKS cache could not be loaded")
    except Exception as e:
        raise Exception(f"JWK decode failed: {str(e)}")

def resolve_user_from_token(token: str, db: Session) -> User:
    try:
        unverified_claims = jwt.get_unverified_claims(token)
        if unverified_claims.get("typ") == "local":
            payload = jwt.decode(token, LOCAL_SECRET_KEY, algorithms=["HS256"])
            username = payload.get("sub")
            if not username:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid authentication token"
                )
            user = db.query(User).filter(User.username == username).first()
            if not user:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="User not found"
                )
            return user

        payload = decode_supabase_token(token)
        supabase_id = payload.get("sub")
        if not supabase_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect email or password"
            )
            
        # Get user from local database by supabase_id (external UUID)
        user = db.query(User).filter(User.supabase_id == supabase_id).first()
        if not user:
            # Check if user already exists by email (to link hybrid/OAuth accounts)
            email = payload.get("email")
            if email:
                user = db.query(User).filter(User.email.ilike(email)).first()
                if user:
                    # Update their supabase_id to link the external identity
                    user.supabase_id = supabase_id
                    try:
                        db.commit()
                        db.refresh(user)
                    except Exception:
                        db.rollback()
                        # If linking failed concurrently, fetch the user again
                        user = db.query(User).filter(User.supabase_id == supabase_id).first()
                        if not user:
                            user = db.query(User).filter(User.email.ilike(email)).first()
            
            if not user:
                try:
                    # Auto-provision user record locally to preserve relational keys
                    username = email.split("@")[0] if email else f"user_{supabase_id[:8]}"
                    
                    # De-duplicate username if already taken
                    base_username = username
                    counter = 1
                    while db.query(User).filter(User.username == username).first():
                        username = f"{base_username}{counter}"
                        counter += 1
                        
                    user = User(
                        supabase_id=supabase_id,
                        email=email,
                        username=username,
                        password_hash=None
                    )
                    db.add(user)
                    db.commit()
                    db.refresh(user)
                    
                    # Seed 8 default trading rules for the user (standard platform onboarding)
                    seed_default_rules(db, user.id)
                except Exception:
                    db.rollback()
                    # A concurrent request might have successfully provisioned the user
                    user = db.query(User).filter(User.supabase_id == supabase_id).first()
                    if not user and email:
                        user = db.query(User).filter(User.email.ilike(email)).first()
                    if not user:
                        raise
            
        return user
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Auth error (deps): {str(e)}"
        )


def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)) -> User:
    return resolve_user_from_token(credentials.credentials, db)

# Reusable IDOR protection dependency
def verify_owner(model):
    def dependency(
        id: int = Path(..., description="ID of the resource to access"),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
    ):
        resource = db.query(model).filter(model.id == id).first()
        if not resource:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Resource not found"
            )
            
        # Verify authenticated user's ID matches owner_id or user_id
        owner_id = getattr(resource, "user_id", None) or getattr(resource, "owner_id", None)
        if owner_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to access this resource"
            )
        return resource
    return dependency
