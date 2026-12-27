import os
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

        heic = self.client.post(
            "/profile/avatar",
            headers=headers,
            files={"file": ("photo.heic", b"heicdata", "image/heic")},
        )
        self.assertEqual(heic.status_code, 400)

        svg = self.client.post(
            "/profile/avatar",
            headers=headers,
            files={"file": ("icon.svg", b"<svg></svg>", "image/svg+xml")},
        )
        self.assertEqual(svg.status_code, 400)

        jpg = self.client.post(
            "/profile/avatar",
            headers=headers,
            files={"file": ("photo.jpg", b"\xff\xd8\xff\xe0", "image/jpg")},
        )
        self.assertEqual(jpg.status_code, 200)
        self.assertTrue(jpg.json()["avatar_url"].startswith("data:image/jpeg;base64,"))

        good = self.client.post(
            "/profile/avatar",
            headers=headers,
            files={"file": ("avatar.png", b"\x89PNG\r\n\x1a\n", "image/png")},
        )
        self.assertEqual(good.status_code, 200)
        self.assertTrue(good.json()["avatar_url"].startswith("data:image/png;base64,"))

        # Oversized (>5MB) avatar must be rejected even without Content-Length hint
        too_big = self.client.post(
            "/profile/avatar",
            headers=headers,
            files={"file": ("big.png", b"\x89PNG" + b"a" * (5 * 1024 * 1024 + 10), "image/png")},
        )
        self.assertEqual(too_big.status_code, 400)

    @patch("email_service.send_otp_email", return_value=(True, ""))
    def test_otp_lockout_and_local_token_works_across_routes(self, mock_send_email):
        # Local signup returns a token that must authenticate protected routes
        signup_res = self.client.post(
            "/auth/signup",
            json={"username": "localtrader", "email": "local@example.com", "password": "secret123"},
        )
        self.assertEqual(signup_res.status_code, 200)
        local_token = signup_res.json()["access_token"]
        me_res = self.client.get("/profile/me", headers={"Authorization": f"Bearer {local_token}"})
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["username"], "localtrader")

        # 5 wrong OTP attempts invalidate OTP with 429
        self.assertEqual(self.client.post("/auth/forgot-password", json={"email": "local@example.com"}).status_code, 200)
        real_otp = mock_send_email.call_args.kwargs["otp_code"]
        wrong_otp = "000000" if real_otp != "000000" else "999999"

        for i in range(4):
            r = self.client.post("/auth/verify-otp", json={"email": "local@example.com", "otp": wrong_otp})
            self.assertEqual(r.status_code, 400, f"Attempt {i + 1} failed")
        r5 = self.client.post("/auth/verify-otp", json={"email": "local@example.com", "otp": wrong_otp})
        self.assertEqual(r5.status_code, 429)

        # Even the previously valid OTP is now invalidated
        after = self.client.post("/auth/verify-otp", json={"email": "local@example.com", "otp": real_otp})
        self.assertEqual(after.status_code, 400)

    def test_login_lockout_scoped_per_user_and_ignores_spoofed_xff(self):
        self.client.post(
            "/auth/signup",
            json={"username": "victim1", "email": "v1@example.com", "password": "correct-password"},
        )
        self.client.post(
            "/auth/signup",
            json={"username": "otheruser", "email": "other@example.com", "password": "correct-password"},
        )

        # Attacker rotates left-most X-Forwarded-For while rightmost proxy hop stays fixed
        for i in range(4):
            r = self.client.post(
                "/auth/login",
                headers={"X-Forwarded-For": f"10.0.0.{i}, 203.0.113.9"},
                json={"username": "victim1", "password": "wrong"},
            )
            self.assertEqual(r.status_code, 401)
        r5 = self.client.post(
            "/auth/login",
            headers={"X-Forwarded-For": "10.0.0.99, 203.0.113.9"},
            json={"username": "victim1", "password": "wrong"},
        )
        self.assertEqual(r5.status_code, 423)

        # Another user on the same proxy IP is NOT locked out
        ok_other = self.client.post(
            "/auth/login",
            headers={"X-Forwarded-For": "203.0.113.9"},
            json={"username": "otheruser", "password": "correct-password"},
        )
        self.assertEqual(ok_other.status_code, 200)

    def test_prune_in_memory_security_state_removes_expired_entries(self):
        import time
        from redis_client import in_memory_limits, in_memory_lockouts, prune_in_memory_security_state

        now = time.time()
        in_memory_limits["/auth/login:old"] = [now - 120]
        in_memory_limits["/auth/login:fresh"] = [now - 5]
        in_memory_lockouts["olduser:1.2.3.4"] = {"attempts": 0, "lock_until": now - 10}
        in_memory_lockouts["active:1.2.3.4"] = {"attempts": 0, "lock_until": now + 600}

        prune_in_memory_security_state(now)
        self.assertNotIn("/auth/login:old", in_memory_limits)
        self.assertIn("/auth/login:fresh", in_memory_limits)
        self.assertNotIn("olduser:1.2.3.4", in_memory_lockouts)
        self.assertIn("active:1.2.3.4", in_memory_lockouts)

    def test_update_me_allows_editing_username_and_enforces_uniqueness(self):
        h1 = test_helpers.auth_headers(sub="supa-rename-1", email="rename1@example.com")
        h2 = test_helpers.auth_headers(sub="supa-rename-2", email="rename2@example.com")
        self.assertEqual(self.client.get("/profile/me", headers=h1).status_code, 200)
        self.assertEqual(self.client.get("/profile/me", headers=h2).status_code, 200)

        # User 1 updates username successfully and pricing field is gone
        upd = self.client.put("/profile/me", headers=h1, json={"username": "edge_master"})
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["username"], "edge_master")
        self.assertNotIn("subscription_tier", upd.json())

        # Empty username rejected
        empty_res = self.client.put("/profile/me", headers=h1, json={"username": "   "})
        self.assertEqual(empty_res.status_code, 400)

        # User 2 cannot steal User 1's username (case-insensitive)
        dup_res = self.client.put("/profile/me", headers=h2, json={"username": "Edge_Master"})
        self.assertEqual(dup_res.status_code, 400)

    def test_passwords_use_argon2id_and_migrate_legacy_bcrypt_on_login(self):
        from passlib.context import CryptContext

        signup_res = self.client.post(
            "/auth/signup",
            json={"username": "argonuser", "email": "argon@example.com", "password": "strong-password-123"},
        )
        self.assertEqual(signup_res.status_code, 200)

        legacy_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
        legacy_hash = legacy_ctx.hash("legacy-password-123")
        db = test_helpers.SessionLocal()
        try:
            argon_user = db.query(User).filter(User.username == "argonuser").first()
            self.assertTrue(argon_user.password_hash.startswith("$argon2id$"))

            legacy_user = User(
                username="legacyuser",
                email="legacy@example.com",
                password_hash=legacy_hash,
            )
            db.add(legacy_user)
            db.commit()
        finally:
            db.close()

        login_res = self.client.post(
            "/auth/login",
            json={"username": "legacyuser", "password": "legacy-password-123"},
        )
        self.assertEqual(login_res.status_code, 200)

        db = test_helpers.SessionLocal()
        try:
            upgraded_user = db.query(User).filter(User.username == "legacyuser").first()
            self.assertTrue(upgraded_user.password_hash.startswith("$argon2id$"))
        finally:
            db.close()

    @patch("routers.coach.get_gemini_response", return_value="Disciplined setup confirmed.")
    def test_ai_coach_rate_limiting_returns_429_with_cors_and_isolated_buckets(self, _mock_ai):
        headers = test_helpers.auth_headers(sub="supa-coach-rl", email="coachrl@example.com")
        headers["Origin"] = "http://localhost:5173"

        for i in range(15):
            res = self.client.post(
                "/coach/chat",
                headers=headers,
                json={"role": "user", "content": f"Check trade {i}"},
            )
            self.assertEqual(res.status_code, 200, f"Request {i + 1} failed unexpectedly: {res.text}")

        blocked = self.client.post(
            "/coach/chat",
            headers=headers,
            json={"role": "user", "content": "Over limit message"},
        )
        self.assertEqual(blocked.status_code, 429)
        self.assertEqual(blocked.headers.get("retry-after"), "60")
        self.assertEqual(blocked.headers.get("access-control-allow-origin"), "http://localhost:5173")
        self.assertIn("Too many AI coach requests", blocked.json()["detail"])

        # Reading history (GET) is not blocked by the AI inference rate limit
        history_res = self.client.get("/coach/history", headers=headers)
        self.assertEqual(history_res.status_code, 200)

        # Auth bucket remains independent from AI Coach rate limit
        signup_res = self.client.post(
            "/auth/signup",
            json={"username": "notblocked", "email": "notblocked@example.com", "password": "password123"},
        )
        self.assertEqual(signup_res.status_code, 200)

    def test_public_email_lookup_removed_and_username_login_does_not_leak_email(self):
        self.client.post(
            "/auth/signup",
            json={"username": "private_trader", "email": "private@example.com", "password": "secret-password-123"},
        )

        # Removed public PII endpoint must not resolve
        leaked = self.client.get("/auth/email-by-username/private_trader")
        self.assertEqual(leaked.status_code, 404)

        # Unknown and wrong-password username login both return identical generic 401
        missing = self.client.post(
            "/auth/username-login",
            json={"username": "nobody_here", "password": "wrong"},
        )
        wrong_pw = self.client.post(
            "/auth/username-login",
            json={"username": "private_trader", "password": "wrong"},
        )
        self.assertEqual(missing.status_code, 401)
        self.assertEqual(wrong_pw.status_code, 401)
        self.assertEqual(missing.json()["detail"], wrong_pw.json()["detail"])

        # Valid Supabase password grant via server proxy returns tokens without email
        from unittest.mock import MagicMock
        fake_supa = MagicMock(status_code=200)
        fake_supa.json.return_value = {"access_token": "supa-access", "refresh_token": "supa-refresh"}
        with patch.dict(os.environ, {"SUPABASE_ANON_KEY": "test-anon-key"}), \
             patch("routers.auth.httpx.post", return_value=fake_supa) as mock_post:
            ok = self.client.post(
                "/auth/username-login",
                json={"username": "Private_Trader", "password": "secret-password-123"},
            )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()["provider"], "supabase")
        self.assertNotIn("email", ok.json())
        self.assertEqual(mock_post.call_args.kwargs["json"]["email"], "private@example.com")

    def test_supabase_auto_provision_preserves_signup_username_and_dedups_case_insensitively(self):
        h1 = test_helpers.auth_headers(sub="supa-meta-1", email="john.doe99@example.com", username="Pro_Trader")
        r1 = self.client.get("/profile/me", headers=h1)
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.json()["username"], "Pro_Trader")

        h2 = test_helpers.auth_headers(sub="supa-meta-2", email="other99@example.com", username="pro_trader")
        r2 = self.client.get("/profile/me", headers=h2)
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json()["username"], "pro_trader1")


if __name__ == "__main__":
    unittest.main()
