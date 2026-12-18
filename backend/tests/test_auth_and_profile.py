import unittest
from unittest.mock import patch

import test_helpers
from models import User


class TestAuthAndProfile(unittest.TestCase):
    def setUp(self):
        test_helpers.reset_database()
        self.client = test_helpers.get_test_client()

    def test_root_health(self):
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"message": "BehaviorEdge API is running"})

    def test_unauthenticated_requests_rejected(self):
        res = self.client.get("/profile/me")
        self.assertIn(res.status_code, (401, 403, 422))

    def test_supabase_auto_provision_and_default_rules(self):
        headers = test_helpers.auth_headers(sub="supa-100", email="alice@example.com")
        me_res = self.client.get("/profile/me", headers=headers)
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["email"], "alice@example.com")
        self.assertEqual(me_res.json()["username"], "alice")

        # 8 default rules seeded on provisioning
        rules_res = self.client.get("/rules/", headers=headers)
        self.assertEqual(rules_res.status_code, 200)
        self.assertEqual(len(rules_res.json()), 8)

    def test_cross_user_isolation_on_rules(self):
        h1 = test_helpers.auth_headers(sub="supa-1", email="user1@example.com")
        h2 = test_helpers.auth_headers(sub="supa-2", email="user2@example.com")

        created = self.client.post(
            "/rules/",
            headers=h1,
            json={"rule_text": "User1 secret rule", "category": "Risk Rules", "is_active": True},
        )
        self.assertEqual(created.status_code, 200)
        rule_id = created.json()["id"]

        # User 2 cannot update or delete User 1's rule
        upd = self.client.put(f"/rules/{rule_id}", headers=h2, json={"rule_text": "Hacked"})
        self.assertEqual(upd.status_code, 404)
        dele = self.client.delete(f"/rules/{rule_id}", headers=h2)
        self.assertEqual(dele.status_code, 404)

    def test_change_password_without_local_hash_returns_400(self):
        headers = test_helpers.auth_headers(sub="supa-oauth", email="oauth@example.com")
        # Trigger auto-provision (password_hash is None)
        self.assertEqual(self.client.get("/profile/me", headers=headers).status_code, 200)

        res = self.client.post(
            "/profile/change-password",
            headers=headers,
            json={"current_password": "anything", "new_password": "newpassword123"},
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("No local password", res.json()["detail"])

    @patch("email_service.send_otp_email", return_value=(True, ""))
    def test_otp_password_reset_and_change_password_flow(self, mock_send_email):
        headers = test_helpers.auth_headers(sub="supa-otp", email="otpuser@example.com")
        self.assertEqual(self.client.get("/profile/me", headers=headers).status_code, 200)

        # Step 1: Request OTP
        forgot = self.client.post("/auth/forgot-password", json={"email": "otpuser@example.com"})
        self.assertEqual(forgot.status_code, 200)
        mock_send_email.assert_called_once()
        otp_code = mock_send_email.call_args.kwargs["otp_code"]
        self.assertEqual(len(otp_code), 6)

        # Step 2: Verify OTP
        verify = self.client.post(
            "/auth/verify-otp",
            json={"email": "otpuser@example.com", "otp": otp_code},
        )
        self.assertEqual(verify.status_code, 200)
        reset_token = verify.json()["reset_token"]

        # Step 3: Reset password
        reset = self.client.post(
            "/auth/reset-password",
            json={"reset_token": reset_token, "new_password": "password123"},
        )
        self.assertEqual(reset.status_code, 200)

        # Step 4: Now change-password works using the newly set local password
        chg = self.client.post(
            "/profile/change-password",
            headers=headers,
            json={"current_password": "password123", "new_password": "updated456"},
        )
        self.assertEqual(chg.status_code, 200)

        # Step 5: Login endpoint + security_middleware work cleanly with in-memory Redis fallback
        login_res = self.client.post(
            "/auth/login",
            json={"username": "otpuser", "password": "updated456"},
        )
        self.assertEqual(login_res.status_code, 200)
        self.assertIn("access_token", login_res.json())

        # Confirm DB updated
        db = test_helpers.SessionLocal()
        try:
            user = db.query(User).filter(User.email == "otpuser@example.com").first()
            self.assertIsNotNone(user.password_hash)
        finally:
            db.close()

    def test_avatar_upload_validation(self):
        headers = test_helpers.auth_headers(sub="supa-avatar", email="avatar@example.com")
        bad = self.client.post(
            "/profile/avatar",
            headers=headers,
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        self.assertEqual(bad.status_code, 400)

        good = self.client.post(
            "/profile/avatar",
            headers=headers,
            files={"file": ("avatar.png", b"\x89PNG\r\n\x1a\n", "image/png")},
        )
        self.assertEqual(good.status_code, 200)
        self.assertTrue(good.json()["avatar_url"].startswith("data:image/png;base64,"))


if __name__ == "__main__":
    unittest.main()
