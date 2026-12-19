import os
import hmac
import hashlib
import json
import time
from fastapi import APIRouter, Request, Depends, HTTPException, Header, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from models import User, ProcessedEvent
from logging_config import logger

router = APIRouter(prefix="/webhooks", tags=["Webhooks"])

STRIPE_WEBHOOK_SECRET = os.getenv("STRIPE_WEBHOOK_SECRET")
STRIPE_SIGNATURE_TOLERANCE_SECONDS = 300


def apply_subscription_update(db: Session, event_data: dict) -> None:
    data_object = event_data.get("data", {}).get("object", {})
    customer_email = (
        data_object.get("customer_details", {}).get("email")
        or data_object.get("email")
        or data_object.get("metadata", {}).get("email")
    )
    if not customer_email:
        logger.warning("Stripe webhook contains no customer email, skipping db update")
        return

    event_type = event_data.get("type")
    subscription_status = data_object.get("status")

    if event_type == "customer.subscription.deleted" or subscription_status in ("canceled", "unpaid", "incomplete_expired"):
        tier = "free"
    elif event_type in ("customer.subscription.created", "customer.subscription.updated"):
        if subscription_status not in ("active", "trialing"):
            logger.info(f"Ignoring non-active Stripe subscription status '{subscription_status}' for {customer_email}")
            return
        items_data = data_object.get("items", {}).get("data", [])
        price_id = items_data[0].get("price", {}).get("id") if items_data else None
        premium_price_id = os.getenv("STRIPE_PREMIUM_PRICE_ID")
        tier = "premium" if (premium_price_id and price_id == premium_price_id) else "pro"
    else:
        return

    user = db.query(User).filter(User.email == customer_email).first()
    if user:
        user.subscription_tier = tier
        logger.info(f"Updated subscription tier for user {customer_email} to '{tier}' successfully")
    else:
        logger.warning(f"User with email {customer_email} not found in database for subscription sync")


# Verifies webhook signature locally (Stripe-compatible HMAC verification)
def verify_stripe_signature(payload: bytes, sig_header: str, secret: str) -> bool:
    if not sig_header or not secret:
        return False
    try:
        # Stripe signature format: t=timestamp,v1=signature
        timestamp = ""
        signature = ""
        for pair in sig_header.split(","):
            k, v = pair.split("=", 1)
            if k == "t":
                timestamp = v
            elif k == "v1":
                signature = v

        if not timestamp or not signature:
            return False

        if abs(time.time() - int(timestamp)) > STRIPE_SIGNATURE_TOLERANCE_SECONDS:
            return False

        signed_payload = f"{timestamp}.".encode("utf-8") + payload
        expected_sig = hmac.new(
            secret.encode("utf-8"),
            signed_payload,
            hashlib.sha256
        ).hexdigest()

        return hmac.compare_digest(expected_sig, signature)
    except Exception:
        return False


@router.post("/stripe")
async def stripe_webhook(
    request: Request,
    stripe_signature: str = Header(None, alias="Stripe-Signature"),
    db: Session = Depends(get_db)
):
    payload = await request.body()

    if not verify_stripe_signature(payload, stripe_signature, STRIPE_WEBHOOK_SECRET):
        logger.warning("Stripe signature verification failed")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid signature verification"
        )

    try:
        event_data = json.loads(payload.decode("utf-8"))
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid JSON payload"
        )

    event_id = event_data.get("id")
    if not event_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing event ID"
        )

    # Enforce idempotency and subscription update inside a single atomic DB transaction
    processed = db.query(ProcessedEvent).filter(ProcessedEvent.event_id == event_id).first()
    if processed:
        logger.info(f"Duplicate Stripe event {event_id} ignored (already processed)")
        return {"status": "ignored", "reason": "already_processed"}

    try:
        db.add(ProcessedEvent(event_id=event_id))
        apply_subscription_update(db, event_data)
        db.commit()
    except IntegrityError:
        db.rollback()
        logger.info(f"Duplicate concurrent Stripe event {event_id} ignored (already processed)")
        return {"status": "ignored", "reason": "already_processed"}
    except Exception as e:
        db.rollback()
        logger.error(f"Failed to process Stripe webhook {event_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to process webhook"
        )

    return {"status": "success", "event_id": event_id}
