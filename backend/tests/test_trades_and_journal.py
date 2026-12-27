import base64
import os
import tempfile
import unittest
from unittest.mock import patch, MagicMock
from datetime import datetime, timedelta

import test_helpers
from models import JournalMarketEvent, Trade, User
from routers.coach import build_system_prompt


class TestTradesAndJournal(unittest.TestCase):
    def setUp(self):
        test_helpers.reset_database()
        self.client = test_helpers.get_test_client()
        self.headers = test_helpers.auth_headers(sub="supa-trader", email="pro@example.com")

    @patch("routers.coach.get_gemini_response", return_value="Ready to trade with discipline.")
    def test_pre_trade_gate_approval_and_blocks(self, _mock_ai):
        # Approved case
        ok = self.client.post(
            "/coach/pre-trade",
            headers=self.headers,
            json={
                "emotion": "Calm",
                "confidence": 8,
                "revenge_urge": False,
                "setup_validated": True,
            },
        )
        self.assertEqual(ok.status_code, 200)
        self.assertTrue(ok.json()["approved"])
        self.assertEqual(ok.json()["block_reasons"], [])

        # Blocked case (Angry + revenge_urge + low confidence + unvalidated)
        blocked = self.client.post(
            "/coach/pre-trade",
            headers=self.headers,
            json={
                "emotion": "Angry",
                "confidence": 2,
                "revenge_urge": True,
                "setup_validated": False,
            },
        )
        self.assertEqual(blocked.status_code, 200)
        self.assertFalse(blocked.json()["approved"])
        self.assertEqual(len(blocked.json()["block_reasons"]), 4)

    def test_log_trade_and_sync_delete_with_journal(self):
        trade_payload = {
            "capital": 10000.0,
            "risk_percent": 1.0,
            "planned_risk": 100.0,
            "actual_risk": 100.0,
            "emotion_before": "Calm",
            "emotion_after": "Calm",
            "rule_followed": True,
            "outcome": "win",
            "pnl_amount": 250.0,
            "rdi": 0.0,
            "evi": 0.0,
            "discipline_score": 100.0,
            "daily_loss": 0.0,
            "violations": "[]",
            "pre_trade_approved": True,
        }
        res = self.client.post("/trades/", headers=self.headers, json=trade_payload)
        self.assertEqual(res.status_code, 200)
        trade_id = res.json()["id"]
        self.assertEqual(res.json()["discipline_score"], 100.0)

        # Corresponding JournalTrade should be present
        jt_list = self.client.get("/api/journal/trades", headers=self.headers)
        self.assertEqual(jt_list.status_code, 200)
        self.assertEqual(len(jt_list.json()), 1)
        self.assertEqual(jt_list.json()[0]["net_pnl_usd"], 250.0)

        # Dashboard stats reflect the trade
        stats = self.client.get("/dashboard/stats", headers=self.headers)
        self.assertEqual(stats.status_code, 200)
        self.assertEqual(stats.json()["total_trades"], 1)
        self.assertEqual(stats.json()["win_rate"], 100.0)
        self.assertEqual(stats.json()["net_pnl"], 250.0)

        # Deleting platform trade deletes synced JournalTrade too
        del_res = self.client.delete(f"/trades/{trade_id}", headers=self.headers)
        self.assertEqual(del_res.status_code, 200)

        jt_after = self.client.get("/api/journal/trades", headers=self.headers)
        self.assertEqual(jt_after.status_code, 200)
        self.assertEqual(len(jt_after.json()), 0)

    def test_journal_crud_analytics_and_rule_checks(self):
        today_str = datetime.utcnow().strftime("%Y-%m-%d")

        # Create winning and losing journal trades
        t1 = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "btcusdt",
                "date": today_str,
                "market": "Crypto",
                "direction": "Long",
                "session": "New York",
                "setup_type": "Fair Value Gap",
                "confluences": ["FVG", "HTF OB"],
                "mistakes": [],
                "pnl_usd": 400.0,
                "fee_usd": -10.0,
                "net_pnl_usd": 390.0,
                "outcome": "Win",
            },
        )
        self.assertEqual(t1.status_code, 200)
        self.assertEqual(t1.json()["pair_instrument"], "BTCUSDT")
        t1_id = t1.json()["id"]

        t2 = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "ethusdt",
                "date": today_str,
                "market": "Crypto",
                "direction": "Short",
                "session": "London",
                "setup_type": "Order Block",
                "confluences": ["HTF OB"],
                "mistakes": ["Early Entry"],
                "pnl_usd": -100.0,
                "fee_usd": -5.0,
                "net_pnl_usd": -105.0,
                "outcome": "Loss",
            },
        )
        self.assertEqual(t2.status_code, 200)

        # Summary analytics
        summary = self.client.get("/api/journal/analytics/summary", headers=self.headers)
        self.assertEqual(summary.status_code, 200)
        s = summary.json()
        self.assertEqual(s["totalTrades"], 2)
        self.assertEqual(s["totalNetPnl"], 285.0)
        self.assertEqual(s["winRate"], 50.0)
        self.assertEqual(s["totalFees"], 15.0)

        # Charts analytics
        charts = self.client.get("/api/journal/analytics/charts", headers=self.headers)
        self.assertEqual(charts.status_code, 200)
        self.assertEqual(charts.json()["mostCommonMistakes"][0]["mistake"], "Early Entry")

        # Bulk rule checks on trade 1
        rules = self.client.get("/rules/", headers=self.headers).json()
        bulk = self.client.post(
            "/api/journal/rule_checks/bulk",
            headers=self.headers,
            json={
                "trade_id": t1_id,
                "date": today_str,
                "checks": [
                    {"rule_id": rules[0]["id"], "was_followed": True},
                    {"rule_id": rules[1]["id"], "was_followed": False},
                ],
            },
        )
        self.assertEqual(bulk.status_code, 200)
        self.assertEqual(bulk.json()["followed"], 1)
        self.assertEqual(bulk.json()["broken"], 1)

    def test_forex_calendar_prunes_stale_autofetched_and_filters_week(self):
        # Provision user
        self.assertEqual(self.client.get("/profile/me", headers=self.headers).status_code, 200)
        db = test_helpers.SessionLocal()
        try:
            user = db.query(User).filter(User.email == "pro@example.com").first()
            # Seed stale June/July Auto-Fetched events + one manual historical event
            db.add(JournalMarketEvent(
                user_id=user.id, date="2026-06-25", time="8:30am",
                title="Stale June CPI", category="USD", impact="High", notes="Auto-Fetched",
            ))
            db.add(JournalMarketEvent(
                user_id=user.id, date="2026-07-02", time="8:30am",
                title="Stale July NFP", category="USD", impact="High", notes="Auto-Fetched",
            ))
            db.add(JournalMarketEvent(
                user_id=user.id, date="2026-06-20", time="10:00am",
                title="Manual June Note", category="USD", impact="High", notes="Manually Added",
            ))
            db.commit()
        finally:
            db.close()

        today = datetime.utcnow().date()
        week_start = today - timedelta(days=(today.weekday() + 1) % 7)  # Sunday
        week_end = week_start + timedelta(days=6)  # Saturday
        this_week_iso = f"{today.strftime('%Y-%m-%d')}T08:30:00-05:00"

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = [
            {
                "title": "Latest Week Core PPI",
                "country": "USD",
                "date": this_week_iso,
                "impact": "High",
                "forecast": "0.2%",
                "previous": "0.1%",
            }
        ]

        with tempfile.TemporaryDirectory() as tmpdir:
            temp_cache = os.path.join(tmpdir, "cache.json")
            with patch("routers.journal_elements.CACHE_FILE", temp_cache), \
                 patch("routers.journal_elements.requests.get", return_value=mock_resp):
                res = self.client.get(
                    f"/api/journal/market_events?date_from={week_start.isoformat()}&date_to={week_end.isoformat()}",
                    headers=self.headers,
                )

        self.assertEqual(res.status_code, 200)
        events = res.json()
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["title"], "Latest Week Core PPI")

        # Verify stale Auto-Fetched rows were pruned, while Manual June Note stayed for Macro Events history
        db = test_helpers.SessionLocal()
        try:
            titles = {e.title for e in db.query(JournalMarketEvent).all()}
            self.assertNotIn("Stale June CPI", titles)
            self.assertNotIn("Stale July NFP", titles)
            self.assertIn("Manual June Note", titles)
            self.assertIn("Latest Week Core PPI", titles)
        finally:
            db.close()

    def test_gated_journal_trade_returns_behavioral_metrics_and_links_explicitly(self):
        today_str = datetime.utcnow().strftime("%Y-%m-%d")
        # Log two trades on the SAME day with IDENTICAL net PnL
        r1 = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "BTCUSDT",
                "date": today_str,
                "market": "Crypto",
                "direction": "Long",
                "setup_type": "Order Block",
                "pnl_usd": 150.0,
                "fee_usd": 0.0,
                "net_pnl_usd": 150.0,
                "outcome": "Win",
                "emotion_before": "Calm",
                "emotion_after": "Calm",
                "pre_trade_approved": True,
            },
        )
        self.assertEqual(r1.status_code, 200)
        d1 = r1.json()
        self.assertIsNotNone(d1["behavioral_metrics"])
        self.assertEqual(d1["behavioral_metrics"]["discipline_score"], 100.0)

        r2 = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "ETHUSDT",
                "date": today_str,
                "market": "Crypto",
                "direction": "Short",
                "setup_type": "Fair Value Gap",
                "pnl_usd": 150.0,
                "fee_usd": 0.0,
                "net_pnl_usd": 150.0,
                "outcome": "Win",
                "emotion_before": "Calm",
                "emotion_after": "Calm",
                "pre_trade_approved": True,
            },
        )
        self.assertEqual(r2.status_code, 200)
        d2 = r2.json()

        # Deleting first journal trade removes ONLY its linked Trade row
        self.assertEqual(self.client.delete(f"/api/journal/trades/{d1['id']}", headers=self.headers).status_code, 200)
        db = test_helpers.SessionLocal()
        try:
            remaining = db.query(Trade).all()
            self.assertEqual(len(remaining), 1)
            self.assertEqual(remaining[0].journal_trade_id, d2["id"])
        finally:
            db.close()

    def test_weekly_goals_and_review_partial_upsert_persistence(self):
        # 1. Create goal via GoalsView payload
        g_res = self.client.post(
            "/api/journal/weekly_goals",
            headers=self.headers,
            json={
                "week_start": "2026-12-14",
                "goal_text": "Respect max 2 trades/day",
                "pnl_target": 500.0,
                "actual_pnl": 0.0,
                "status": "Pending",
            },
        )
        self.assertEqual(g_res.status_code, 200)
        self.assertEqual(g_res.json()["goal_text"], "Respect max 2 trades/day")
        self.assertEqual(g_res.json()["status"], "Pending")

        # 2. Save WeeklyReview lessons/adjustments without wiping goal_text/status
        rev_res = self.client.post(
            "/api/journal/weekly_goals",
            headers=self.headers,
            json={
                "week_start": "2026-12-14",
                "lessons": "Avoid choppy London open",
                "adjustments": "Wait for NY confirmation",
            },
        )
        self.assertEqual(rev_res.status_code, 200)
        rev = rev_res.json()
        self.assertEqual(rev["goal_text"], "Respect max 2 trades/day")
        self.assertEqual(rev["status"], "Pending")
        self.assertEqual(rev["lessons"], "Avoid choppy London open")
        self.assertEqual(rev["adjustments"], "Wait for NY confirmation")

        # 3. Update status to Achieved without wiping lessons/adjustments
        st_res = self.client.post(
            "/api/journal/weekly_goals",
            headers=self.headers,
            json={"week_start": "2026-12-14", "status": "Achieved"},
        )
        self.assertEqual(st_res.status_code, 200)
        self.assertEqual(st_res.json()["status"], "Achieved")
        self.assertEqual(st_res.json()["lessons"], "Avoid choppy London open")

    def test_ai_coach_prompt_includes_journal_trade_details(self):
        today_str = datetime.utcnow().strftime("%Y-%m-%d")
        self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "NIFTY50",
                "date": today_str,
                "market": "Options",
                "direction": "Long",
                "session": "Asia",
                "setup_type": "Liquidity Sweep",
                "mistakes": ["Early Entry"],
                "pnl_usd": -120.0,
                "fee_usd": 0.0,
                "net_pnl_usd": -120.0,
                "outcome": "Loss",
                "planned_rr": 2.5,
                "actual_rr": -1.0,
            },
        )
        db = test_helpers.SessionLocal()
        try:
            from models import JournalTrade
            trades = db.query(Trade).all()
            jts = db.query(JournalTrade).all()
            prompt = build_system_prompt(trades, None, journal_trades=jts, mode="chat")
            self.assertIn("NIFTY50", prompt)
            self.assertIn("Liquidity Sweep", prompt)
            self.assertIn("Early Entry", prompt)
        finally:
            db.close()

    def test_edit_trade_recomputes_scores_and_preserves_chronological_stats(self):
        today_str = datetime.utcnow().strftime("%Y-%m-%d")
        older_str = (datetime.utcnow() - timedelta(days=1)).strftime("%Y-%m-%d")

        # Older clean win
        t_old = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "BTCUSDT",
                "date": older_str,
                "direction": "Long",
                "pnl_usd": 100.0,
                "fee_usd": 0.0,
                "net_pnl_usd": 100.0,
                "outcome": "Win",
                "emotion_before": "Calm",
                "emotion_after": "Calm",
            },
        ).json()

        # Newer trade today (initially clean win)
        t_new = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "ETHUSDT",
                "date": today_str,
                "direction": "Long",
                "pnl_usd": 200.0,
                "fee_usd": 0.0,
                "net_pnl_usd": 200.0,
                "outcome": "Win",
                "emotion_before": "Calm",
                "emotion_after": "Calm",
            },
        ).json()

        # Edit OLDER trade to a Loss with a mistake -> must update old Trade's score/violations
        # AND dashboard/stats must still reflect the NEWER trade's chronological score (or recompute)
        upd_old = self.client.put(
            f"/api/journal/trades/{t_old['id']}",
            headers=self.headers,
            json={
                "outcome": "Loss",
                "pnl_usd": -250.0,
                "net_pnl_usd": -250.0,
                "mistakes": ["Overlevered"],
                "emotion_after": "Frustrated",
            },
        )
        self.assertEqual(upd_old.status_code, 200)

        db = test_helpers.SessionLocal()
        try:
            old_pt = db.query(Trade).filter(Trade.journal_trade_id == t_old["id"]).first()
            new_pt = db.query(Trade).filter(Trade.journal_trade_id == t_new["id"]).first()
            self.assertFalse(old_pt.rule_followed)
            self.assertGreater(old_pt.rdi, 0)
            self.assertLess(old_pt.discipline_score, 100.0)
            self.assertEqual(old_pt.daily_loss, 250.0)
            stats = self.client.get("/dashboard/stats", headers=self.headers).json()
            self.assertEqual(stats["discipline_score"], round(new_pt.discipline_score, 1))
        finally:
            db.close()

    def test_rule_check_resubmit_does_not_inflate_and_url_validation_works(self):
        today_str = datetime.utcnow().strftime("%Y-%m-%d")

        # Reject javascript: URL in screenshot_url and website
        bad_trade = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "SOLUSDT",
                "date": today_str,
                "direction": "Long",
                "screenshot_url": "javascript:alert(1)",
            },
        )
        self.assertEqual(bad_trade.status_code, 422)
        bad_site = self.client.put(
            "/profile/me",
            headers=self.headers,
            json={"website": "javascript:alert(1)"},
        )
        self.assertEqual(bad_site.status_code, 422)

        # Normal apostrophe and & preserved without HTML entity encoding
        good_trade = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "SOLUSDT",
                "date": today_str,
                "direction": "Long",
                "notes": "Don't chase & stick to plan",
                "screenshot_url": "https://example.com/chart.png",
            },
        )
        self.assertEqual(good_trade.status_code, 200)
        self.assertEqual(good_trade.json()["notes"], "Don't chase & stick to plan")
        tid = good_trade.json()["id"]

        # Re-submitting rule checks must not double-count rule metrics
        rules = self.client.get("/rules/", headers=self.headers).json()
        r0 = rules[0]["id"]
        for broken in (False, True):
            res = self.client.post(
                "/api/journal/rule_checks/bulk",
                headers=self.headers,
                json={"trade_id": tid, "date": today_str, "checks": [{"rule_id": r0, "was_followed": not broken}]},
            )
            self.assertEqual(res.status_code, 200)

        updated_rule = [r for r in self.client.get("/rules/", headers=self.headers).json() if r["id"] == r0][0]
        self.assertEqual(updated_rule["times_checked"], 1)
        self.assertEqual(updated_rule["times_broken"], 1)

    def test_clear_market_events_stays_cleared_without_immediate_resync(self):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        today_iso = f"{datetime.utcnow().strftime('%Y-%m-%d')}T08:30:00-05:00"
        mock_resp.json.return_value = [
            {"title": "CPI m/m", "country": "USD", "date": today_iso, "impact": "High"}
        ]
        with tempfile.TemporaryDirectory() as tmpdir:
            temp_cache = os.path.join(tmpdir, "cache.json")
            with patch("routers.journal_elements.CACHE_FILE", temp_cache), \
                 patch("routers.journal_elements.requests.get", return_value=mock_resp) as mock_get:
                first = self.client.get("/api/journal/market_events", headers=self.headers)
                self.assertEqual(len(first.json()), 1)
                self.assertEqual(self.client.delete("/api/journal/market_events", headers=self.headers).status_code, 200)
                after_clear = self.client.get("/api/journal/market_events", headers=self.headers)
                self.assertEqual(after_clear.json(), [])
                self.assertEqual(mock_get.call_count, 1)

    @patch(
        "routers.coach.synthesize_voice_audio",
        return_value=("UklGRg==", "audio/wav", "gemini-tts"),
    )
    @patch(
        "routers.coach.get_gemini_voice_response",
        return_value={
            "transcript": "I feel frustrated after that loss on gold.",
            "reply": "Step back for ten minutes and follow your daily loss rule.",
        },
    )
    def test_voice_coach_saves_transcript_and_reply(self, mock_voice, mock_tts):
        res = self.client.post(
            "/coach/voice",
            headers=self.headers,
            data={"voice_name": "in_prabhat", "voice_enabled": "true"},
            files={"audio": ("voice.webm", b"webm-audio-bytes", "audio/webm;codecs=opus")},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["user_message"]["role"], "user")
        self.assertEqual(body["user_message"]["content"], "I feel frustrated after that loss on gold.")
        self.assertEqual(body["assistant_message"]["role"], "assistant")
        self.assertIn("Step back", body["assistant_message"]["content"])
        self.assertEqual(body["audio_base64"], "UklGRg==")
        self.assertEqual(body["audio_mime_type"], "audio/wav")
        self.assertEqual(body["audio_source"], "gemini-tts")
        mock_voice.assert_called_once()
        self.assertEqual(mock_voice.call_args.args[2], "audio/webm")
        mock_tts.assert_called_once_with(
            "Step back for ten minutes and follow your daily loss rule.",
            "in_prabhat",
        )

        # When voice_enabled is false, TTS is skipped while chat still persists
        with patch("routers.coach.synthesize_voice_audio") as skipped_tts:
            muted = self.client.post(
                "/coach/voice",
                headers=self.headers,
                data={"voice_name": "jarvis", "voice_enabled": "false"},
                files={"audio": ("voice.webm", b"webm-audio-bytes", "audio/webm")},
            )
            self.assertEqual(muted.status_code, 200)
            self.assertIsNone(muted.json()["audio_base64"])
            self.assertIsNone(muted.json()["audio_source"])
            skipped_tts.assert_not_called()

        history = self.client.get("/coach/history", headers=self.headers).json()
        self.assertEqual(len(history), 4)
        self.assertEqual(history[0]["content"], "I feel frustrated after that loss on gold.")

    def test_voice_prompt_explicitly_allows_hindi_and_bengali(self):
        prompt = build_system_prompt([], None, mode="voice")
        self.assertIn("Hindi", prompt)
        self.assertIn("Bengali", prompt)
        self.assertIn("Ignore any earlier messages", prompt)

    def test_tts_prefers_sarvam_and_selects_language_and_gender(self):
        from types import SimpleNamespace
        from routers.coach import synthesize_voice_audio

        wav_b64 = base64.b64encode(b"RIFF....WAVEfmt ").decode("ascii")
        fake_http = MagicMock(status_code=200)
        fake_http.json.return_value = {"audios": [wav_b64]}

        with patch.dict(os.environ, {"SARVAM_API_KEY": "sarvam-test-key"}), \
             patch("routers.coach.httpx.post", return_value=fake_http) as mock_post:
            b64, mime, src = synthesize_voice_audio("आपकी मदद के लिए तैयार हूँ", "female")
            self.assertEqual((b64, mime, src), (wav_b64, "audio/wav", "sarvam-tts"))
            sent_payload = mock_post.call_args.kwargs["json"]
            self.assertEqual(sent_payload["target_language_code"], "hi-IN")
            self.assertEqual(sent_payload["speaker"], "ritu")

            synthesize_voice_audio("আমি সাহায্য করতে পারি", "male")
            bn_payload = mock_post.call_args.kwargs["json"]
            self.assertEqual(bn_payload["target_language_code"], "bn-IN")
            self.assertEqual(bn_payload["speaker"], "shubh")

        # Fallback to Gemini TTS if Sarvam AI fails
        ok_resp = SimpleNamespace(
            candidates=[
                SimpleNamespace(
                    content=SimpleNamespace(
                        parts=[SimpleNamespace(inline_data=SimpleNamespace(data=b"RIFFdata", mime_type="audio/wav"))]
                    )
                )
            ]
        )
        fake_client = MagicMock()
        fake_client.models.generate_content.side_effect = [RuntimeError("503 busy"), ok_resp]
        bad_http = MagicMock(status_code=403)

        with patch.dict(os.environ, {"SARVAM_API_KEY": "sarvam-test-key", "GEMINI_API_KEY": "test-key"}), \
             patch("routers.coach.httpx.post", return_value=bad_http), \
             patch("routers.coach.genai.Client", return_value=fake_client):
            b64, mime, src = synthesize_voice_audio("Stay calm", "female")
            self.assertEqual((mime, src), ("audio/wav", "gemini-tts"))
            self.assertIsNotNone(b64)
            second_call_cfg = fake_client.models.generate_content.call_args_list[1].kwargs["config"]
            self.assertEqual(second_call_cfg.speech_config.language_code, "en-IN")
            self.assertEqual(second_call_cfg.speech_config.voice_config.prebuilt_voice_config.voice_name, "Kore")

    def test_pcm_audio_is_wrapped_with_wav_header(self):
        from routers.coach import _ensure_playable_audio
        wav_bytes, mime = _ensure_playable_audio(b"\x00\x01\x02\x03", "audio/L16;codec=pcm;rate=24000")
        self.assertEqual(mime, "audio/wav")
        self.assertTrue(wav_bytes.startswith(b"RIFF"))
        self.assertIn(b"WAVE", wav_bytes[:16])

    def test_voice_coach_validates_audio_and_transcript(self):
        # Unsupported MIME type
        bad_mime = self.client.post(
            "/coach/voice",
            headers=self.headers,
            files={"audio": ("note.txt", b"hello", "text/plain")},
        )
        self.assertEqual(bad_mime.status_code, 400)

        # Empty file
        empty = self.client.post(
            "/coach/voice",
            headers=self.headers,
            files={"audio": ("empty.webm", b"", "audio/webm")},
        )
        self.assertEqual(empty.status_code, 400)

        # Oversized file (> 5 MB)
        too_big = self.client.post(
            "/coach/voice",
            headers=self.headers,
            files={"audio": ("big.webm", b"a" * (5 * 1024 * 1024 + 1), "audio/webm")},
        )
        self.assertEqual(too_big.status_code, 413)

        # Silent / unintelligible transcript returned by Gemini
        with patch("routers.coach.get_gemini_voice_response", return_value={"transcript": "", "reply": ""}):
            silent = self.client.post(
                "/coach/voice",
                headers=self.headers,
                files={"audio": ("silence.webm", b"1234", "audio/webm")},
            )
            self.assertEqual(silent.status_code, 400)

        # Missing auth
        no_auth = self.client.post(
            "/coach/voice",
            files={"audio": ("voice.webm", b"1234", "audio/webm")},
        )
        self.assertIn(no_auth.status_code, (401, 403))

    def test_gzip_compression_and_calendar_dedup(self):
        res = self.client.get("/openapi.json", headers={"Accept-Encoding": "gzip"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get("content-encoding"), "gzip")

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        today_iso = f"{datetime.utcnow().strftime('%Y-%m-%d')}T08:30:00-05:00"
        mock_resp.json.return_value = [
            {"title": "NFP", "country": "USD", "date": today_iso, "impact": "High", "forecast": "180K"},
            {"title": "NFP", "country": "USD", "date": today_iso, "impact": "High", "forecast": "190K"},
        ]
        with tempfile.TemporaryDirectory() as tmpdir:
            temp_cache = os.path.join(tmpdir, "cache.json")
            with patch("routers.journal_elements.CACHE_FILE", temp_cache), \
                 patch("routers.journal_elements.requests.get", return_value=mock_resp):
                events = self.client.get("/api/journal/market_events", headers=self.headers).json()
                self.assertEqual(len(events), 1)
                self.assertEqual(events[0]["forecast"], "190K")

    def test_journal_create_with_rule_checks_applies_discipline_penalty_and_rolls_back_on_error(self):
        today_str = datetime.utcnow().strftime("%Y-%m-%d")
        rules = self.client.get("/rules/", headers=self.headers).json()
        r0 = rules[0]["id"]

        res = self.client.post(
            "/api/journal/trades",
            headers=self.headers,
            json={
                "pair_instrument": "XAUUSD",
                "date": today_str,
                "market": "Forex",
                "direction": "Long",
                "pnl_usd": 100.0,
                "fee_usd": 0.0,
                "net_pnl_usd": 100.0,
                "outcome": "Win",
                "emotion_before": "Calm",
                "emotion_after": "Calm",
                "rule_checks": [{"rule_id": r0, "was_followed": False}],
            },
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["rules_broken_count"], 1)
        self.assertEqual(body["behavioral_metrics"]["discipline_score"], 90.0)
        self.assertIn("Rule violation", body["behavioral_metrics"]["violations"])

        # Sync error must roll back JournalTrade cleanly (no orphan trade committed)
        from fastapi.testclient import TestClient
        no_raise_client = TestClient(test_helpers.main.app, raise_server_exceptions=False)
        with patch("routers.journal_trades.sync_journal_trade_to_platform", side_effect=RuntimeError("sync boom")):
            failed = no_raise_client.post(
                "/api/journal/trades",
                headers=self.headers,
                json={
                    "pair_instrument": "EURUSD",
                    "date": today_str,
                    "direction": "Short",
                    "pnl_usd": 50.0,
                    "net_pnl_usd": 50.0,
                    "outcome": "Win",
                },
            )
            self.assertEqual(failed.status_code, 500)

        all_trades = self.client.get("/api/journal/trades", headers=self.headers).json()
        self.assertEqual(len(all_trades), 1)

    def test_forex_calendar_shares_global_feed_across_users(self):
        h_user1 = test_helpers.auth_headers(sub="cal-user-1", email="cal1@example.com")
        h_user2 = test_helpers.auth_headers(sub="cal-user-2", email="cal2@example.com")
        today_iso = f"{datetime.utcnow().strftime('%Y-%m-%d')}T08:30:00-05:00"
        mock_resp = MagicMock(status_code=200)
        mock_resp.json.return_value = [
            {"title": "FOMC Rate Decision", "country": "USD", "date": today_iso, "impact": "High"}
        ]

        with tempfile.TemporaryDirectory() as tmpdir:
            temp_cache = os.path.join(tmpdir, "shared_cache.json")
            with patch("routers.journal_elements.CACHE_FILE", temp_cache), \
                 patch("routers.journal_elements.requests.get", return_value=mock_resp) as mock_get:
                ev1 = self.client.get("/api/journal/market_events", headers=h_user1)
                ev2 = self.client.get("/api/journal/market_events", headers=h_user2)

        self.assertEqual(ev1.status_code, 200)
        self.assertEqual(ev2.status_code, 200)
        self.assertEqual(len(ev1.json()), 1)
        self.assertEqual(len(ev2.json()), 1)
        self.assertEqual(mock_get.call_count, 1)


if __name__ == "__main__":
    unittest.main()
