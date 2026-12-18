import unittest
from datetime import datetime, timedelta
from types import SimpleNamespace

import test_helpers  # noqa: F401 - ensures backend path and test env
from scoring import (
    calculate_rdi,
    calculate_evi,
    compute_discipline_score,
    detect_biases,
    check_consecutive_losses,
)


def _mock_trade(
    outcome="win",
    actual_risk=100.0,
    planned_risk=100.0,
    rule_followed=True,
    emotion_before="Calm",
    emotion_after="Calm",
    timestamp=None,
):
    return SimpleNamespace(
        timestamp=timestamp or datetime.utcnow(),
        actual_risk=actual_risk,
        planned_risk=planned_risk,
        rule_followed=rule_followed,
        emotion_before=emotion_before,
        emotion_after=emotion_after,
        outcome=outcome,
    )


class TestScoring(unittest.TestCase):
    def test_calculate_rdi(self):
        self.assertEqual(calculate_rdi(100.0, 0.0), 0.0)
        self.assertEqual(calculate_rdi(100.0, 100.0), 0.0)
        self.assertAlmostEqual(calculate_rdi(150.0, 100.0), 0.5)

    def test_calculate_evi_very_high_penalty(self):
        self.assertEqual(calculate_evi("Calm", "Calm"), 0)
        # Calm (1) -> Angry (5, very_high): |1-5| + 1 = 5
        self.assertEqual(calculate_evi("Calm", "Angry"), 5)
        # Calm (1) -> Anxious (3, medium): |1-3| = 2
        self.assertEqual(calculate_evi("Calm", "Anxious"), 2)

    def test_compute_discipline_score_penalties_and_floor(self):
        today = datetime.utcnow().replace(hour=10, minute=0, second=0, microsecond=0)
        past = [
            _mock_trade(outcome="loss", timestamp=today),
        ]
        # Second consecutive loss same day (-15), over-risk (-10), rule broken (-10), EVI Calm->Angry (5*5=25)
        new_trade = {
            "timestamp": (today + timedelta(hours=1)).isoformat(),
            "actual_risk": 150.0,
            "planned_risk": 100.0,
            "rule_followed": False,
            "emotion_before": "Calm",
            "emotion_after": "Angry",
            "outcome": "loss",
        }
        score = compute_discipline_score(past, new_trade)
        self.assertEqual(score, 40.0)

        # Clamps at 0.0 rather than going negative
        many_bad = [_mock_trade(outcome="loss", actual_risk=200, planned_risk=100, rule_followed=False, timestamp=today) for _ in range(5)]
        self.assertEqual(compute_discipline_score(many_bad, new_trade), 0.0)

    def test_compute_discipline_score_rolling_window_allows_recovery(self):
        base = datetime.utcnow().replace(hour=10, minute=0, second=0, microsecond=0)
        # Old bad trades outside the 20-trade window + 19 clean recent trades
        old_bad = [_mock_trade(outcome="loss", actual_risk=300, planned_risk=100, rule_followed=False, timestamp=base - timedelta(days=30)) for _ in range(5)]
        clean_recent = [_mock_trade(outcome="win", timestamp=base - timedelta(days=20 - i)) for i in range(19)]
        clean_new = {
            "timestamp": base.isoformat(),
            "actual_risk": 100.0,
            "planned_risk": 100.0,
            "rule_followed": True,
            "emotion_before": "Calm",
            "emotion_after": "Calm",
            "outcome": "win",
        }
        self.assertEqual(compute_discipline_score(old_bad + clean_recent, clean_new), 100.0)

    def test_detect_biases(self):
        now = datetime.utcnow()
        past_loss = [_mock_trade(outcome="loss", actual_risk=100.0, timestamp=now)]
        biases = detect_biases(
            past_loss,
            {"actual_risk": 130.0, "emotion_after": "Frustrated"},
        )
        self.assertTrue(any("Revenge Trading" in b for b in biases))
        self.assertTrue(any("Emotional Risk" in b for b in biases))

        past_wins = [_mock_trade(outcome="win", actual_risk=100.0, timestamp=now) for _ in range(3)]
        win_biases = detect_biases(
            past_wins,
            {"actual_risk": 140.0, "emotion_after": "Calm"},
        )
        self.assertTrue(any("Overconfidence" in b for b in win_biases))

        five_today = [_mock_trade(outcome="win", timestamp=now) for _ in range(5)]
        over_biases = detect_biases(
            five_today,
            {"actual_risk": 100.0, "emotion_after": "Calm"},
        )
        self.assertTrue(any("Overtrading" in b for b in over_biases))

    def test_check_consecutive_losses(self):
        now = datetime.utcnow()
        yesterday = now - timedelta(days=1)
        self.assertFalse(check_consecutive_losses([_mock_trade(outcome="loss", timestamp=now)], n=2))
        self.assertFalse(
            check_consecutive_losses(
                [_mock_trade(outcome="loss", timestamp=yesterday), _mock_trade(outcome="loss", timestamp=now)],
                n=2,
            )
        )
        self.assertTrue(
            check_consecutive_losses(
                [_mock_trade(outcome="loss", timestamp=now), _mock_trade(outcome="loss", timestamp=now)],
                n=2,
            )
        )
        self.assertFalse(
            check_consecutive_losses(
                [
                    _mock_trade(outcome="loss", timestamp=now),
                    _mock_trade(outcome="loss", timestamp=now),
                    _mock_trade(outcome="win", timestamp=now),
                ],
                n=2,
            )
        )


if __name__ == "__main__":
    unittest.main()
