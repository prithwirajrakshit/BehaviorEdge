import hashlib
import hmac
import json
import os
import time
import unittest

import test_helpers
from models import User


def _sign_stripe_payload(payload_bytes: bytes, secret: str) -> str:
    ts = str(int(time.time()))
    signed_payload = f"{ts}.".encode("utf-8") + payload_bytes
    sig = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    return f"t={ts},v1={sig}"


class TestStripeWebhooks(unittest.TestCase):
    def setUp(self):
        test_helpers.reset_database()
        self.client = test_helpers.get_test_client()

    def test_rejects_missing_or_invalid_signature(self):
        payload = json.dumps({"id": "evt_bad_1", "type": "customer.subscription.updated"}).encode("utf-8")

        missing_sig = self.client.post("/webhooks/stripe", content=payload)
        self.assertEqual(missing_sig.status_code, 400)

        bad_sig = self.client.post(
            "/webhooks/stripe",
            content=payload,
            headers={"Stripe-Signature": "t=12345,v1=deadbeef"},
        )
        self.assertEqual(bad_sig.status_code, 400)

    def test_valid_webhook_updates_subscription_and_is_idempotent(self):
        # Provision user first
        headers = test_helpers.auth_headers(sub="supa-sub", email="prouser@example.com")
        self.assertEqual(self.client.get("/profile/me", headers=headers).status_code, 200)

        event = {
            "id": "evt_sub_001",
            "type": "customer.subscription.updated",
            "data": {
                "object": {
                    "status": "active",
                    "customer_details": {"email": "prouser@example.com"},
                    "items": {"data": [{"price": {"id": "price_pro_monthly"}}]},
                }
            },
        }
        payload = json.dumps(event).encode("utf-8")
        sig_header = _sign_stripe_payload(payload, os.environ["STRIPE_WEBHOOK_SECRET"])

        # First delivery processes and updates tier via BackgroundTasks using fresh SessionLocal
        res1 = self.client.post(
            "/webhooks/stripe",
            content=payload,
            headers={"Stripe-Signature": sig_header},
        )
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res1.json()["status"], "success")

        db = test_helpers.SessionLocal()
        try:
            user = db.query(User).filter(User.email == "prouser@example.com").first()
            self.assertEqual(user.subscription_tier, "pro")
        finally:
            db.close()

        # Duplicate event delivery is ignored idempotently
        res2 = self.client.post(
            "/webhooks/stripe",
            content=payload,
            headers={"Stripe-Signature": sig_header},
        )
        self.assertEqual(res2.status_code, 200)
        self.assertEqual(res2.json()["status"], "ignored")
        self.assertEqual(res2.json()["reason"], "already_processed")


if __name__ == "__main__":
    unittest.main()
