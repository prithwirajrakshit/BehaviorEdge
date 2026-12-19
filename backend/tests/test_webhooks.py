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

    def test_unpaid_status_does_not_upgrade_and_stale_signature_rejected(self):
        headers = test_helpers.auth_headers(sub="supa-sub-2", email="unpaid@example.com")
        self.assertEqual(self.client.get("/profile/me", headers=headers).status_code, 200)

        # Incomplete checkout must NOT grant pro
        incomplete_event = {
            "id": "evt_incomplete_1",
            "type": "customer.subscription.created",
            "data": {
                "object": {
                    "status": "incomplete",
                    "customer_details": {"email": "unpaid@example.com"},
                    "items": {"data": [{"price": {"id": "price_pro_monthly"}}]},
                }
            },
        }
        payload = json.dumps(incomplete_event).encode("utf-8")
        sig = _sign_stripe_payload(payload, os.environ["STRIPE_WEBHOOK_SECRET"])
        res = self.client.post("/webhooks/stripe", content=payload, headers={"Stripe-Signature": sig})
        self.assertEqual(res.status_code, 200)

        db = test_helpers.SessionLocal()
        try:
            user = db.query(User).filter(User.email == "unpaid@example.com").first()
            self.assertEqual(user.subscription_tier, "free")
        finally:
            db.close()

        # Signature older than 5 minutes must be rejected
        old_ts = str(int(time.time()) - 600)
        signed_old = f"{old_ts}.".encode("utf-8") + payload
        old_sig = hmac.new(os.environ["STRIPE_WEBHOOK_SECRET"].encode("utf-8"), signed_old, hashlib.sha256).hexdigest()
        stale_res = self.client.post(
            "/webhooks/stripe",
            content=payload,
            headers={"Stripe-Signature": f"t={old_ts},v1={old_sig}"},
        )
        self.assertEqual(stale_res.status_code, 400)

    def test_premium_price_env_grants_premium(self):
        headers = test_helpers.auth_headers(sub="supa-prem", email="prem@example.com")
        self.assertEqual(self.client.get("/profile/me", headers=headers).status_code, 200)

        event = {
            "id": "evt_prem_1",
            "type": "customer.subscription.updated",
            "data": {
                "object": {
                    "status": "active",
                    "customer_details": {"email": "prem@example.com"},
                    "items": {"data": [{"price": {"id": "price_real_prem_999"}}]},
                }
            },
        }
        payload = json.dumps(event).encode("utf-8")
        sig = _sign_stripe_payload(payload, os.environ["STRIPE_WEBHOOK_SECRET"])
        prev = os.environ.get("STRIPE_PREMIUM_PRICE_ID")
        os.environ["STRIPE_PREMIUM_PRICE_ID"] = "price_real_prem_999"
        try:
            res = self.client.post("/webhooks/stripe", content=payload, headers={"Stripe-Signature": sig})
            self.assertEqual(res.status_code, 200)
        finally:
            if prev is None:
                os.environ.pop("STRIPE_PREMIUM_PRICE_ID", None)
            else:
                os.environ["STRIPE_PREMIUM_PRICE_ID"] = prev

        db = test_helpers.SessionLocal()
        try:
            user = db.query(User).filter(User.email == "prem@example.com").first()
            self.assertEqual(user.subscription_tier, "premium")
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
