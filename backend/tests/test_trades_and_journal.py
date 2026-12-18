import os
import tempfile
import unittest
from unittest.mock import patch, MagicMock
from datetime import datetime, timedelta

import test_helpers
from models import JournalMarketEvent, User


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

        # Charts & fees analytics
        charts = self.client.get("/api/journal/analytics/charts", headers=self.headers)
        self.assertEqual(charts.status_code, 200)
        self.assertEqual(charts.json()["mostCommonMistakes"][0]["mistake"], "Early Entry")

        fees = self.client.get("/api/journal/analytics/fees", headers=self.headers)
        self.assertEqual(fees.status_code, 200)
        self.assertEqual(fees.json()["totalFees"], 15.0)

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


if __name__ == "__main__":
    unittest.main()
