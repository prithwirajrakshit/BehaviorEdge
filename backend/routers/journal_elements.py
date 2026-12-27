from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models import (
    User,
    JournalDailyNote,
    JournalWeeklyGoal,
    JournalAccountBalance,
    JournalMarketEvent,
    JournalRuleCheck,
    JournalTrade,
    Rule
)
from schemas import (
    DailyNoteUpsert,
    DailyNoteOut,
    WeeklyGoalUpsert,
    WeeklyGoalOut,
    AccountBalanceCreate,
    AccountBalanceOut,
    MarketEventCreate,
    MarketEventUpdate,
    MarketEventOut,
    RuleCheckBulk,
    RuleCheckOut
)
from dependencies import get_current_user
from redis_client import redis_client
from typing import List, Optional
import datetime
import os
import threading
import time
import json
import requests

router = APIRouter(prefix="/journal", tags=["Journal Elements"])

# ── Daily Notes ───────────────────────────────────────────────

@router.get("/daily_notes", response_model=List[DailyNoteOut])
def get_daily_notes(date: Optional[str] = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if date:
        note = db.query(JournalDailyNote).filter(JournalDailyNote.user_id == user.id, JournalDailyNote.date == date).first()
        return [note] if note else []
    return db.query(JournalDailyNote).filter(JournalDailyNote.user_id == user.id).order_by(JournalDailyNote.date.desc()).all()

@router.post("/daily_notes", response_model=DailyNoteOut)
def upsert_daily_note(data: DailyNoteUpsert, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    note = db.query(JournalDailyNote).filter(JournalDailyNote.user_id == user.id, JournalDailyNote.date == data.date).first()
    if note:
        note.pre_market_note = data.pre_market_note or ""
        note.post_session_note = data.post_session_note or ""
        note.bias = data.bias or ""
        note.key_levels = data.key_levels or ""
        note.discipline_score = data.discipline_score or 0
    else:
        note = JournalDailyNote(
            user_id=user.id,
            date=data.date,
            pre_market_note=data.pre_market_note or "",
            post_session_note=data.post_session_note or "",
            bias=data.bias or "",
            key_levels=data.key_levels or "",
            discipline_score=data.discipline_score or 0
        )
        db.add(note)
    db.commit()
    db.refresh(note)
    return note

# ── Weekly Goals ──────────────────────────────────────────────

@router.get("/weekly_goals", response_model=List[WeeklyGoalOut])
def get_weekly_goals(week_start: Optional[str] = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if week_start:
        goal = db.query(JournalWeeklyGoal).filter(JournalWeeklyGoal.user_id == user.id, JournalWeeklyGoal.week_start == week_start).first()
        return [goal] if goal else []
    return db.query(JournalWeeklyGoal).filter(JournalWeeklyGoal.user_id == user.id).order_by(JournalWeeklyGoal.week_start.desc()).all()

@router.post("/weekly_goals", response_model=WeeklyGoalOut)
def upsert_weekly_goal(data: WeeklyGoalUpsert, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    goal = db.query(JournalWeeklyGoal).filter(JournalWeeklyGoal.user_id == user.id, JournalWeeklyGoal.week_start == data.week_start).first()
    if goal:
        if data.goal_text is not None:
            goal.goal_text = data.goal_text
        if data.pnl_target is not None:
            goal.pnl_target = data.pnl_target
        if data.win_rate_target is not None:
            goal.win_rate_target = data.win_rate_target
        if data.max_mistakes is not None:
            goal.max_mistakes = data.max_mistakes
        if data.actual_pnl is not None:
            goal.actual_pnl = data.actual_pnl
        if data.status is not None:
            goal.status = data.status
        if data.lessons is not None:
            goal.lessons = data.lessons
        if data.adjustments is not None:
            goal.adjustments = data.adjustments
        if data.notes is not None:
            goal.notes = data.notes
    else:
        goal = JournalWeeklyGoal(
            user_id=user.id,
            week_start=data.week_start,
            goal_text=data.goal_text or "",
            pnl_target=data.pnl_target or 0.0,
            win_rate_target=data.win_rate_target or 0.0,
            max_mistakes=data.max_mistakes or 0,
            actual_pnl=data.actual_pnl or 0.0,
            status=data.status or "Pending",
            lessons=data.lessons or "",
            adjustments=data.adjustments or "",
            notes=data.notes or ""
        )
        db.add(goal)
    db.commit()
    db.refresh(goal)
    return goal

# ── Account Balances ──────────────────────────────────────────

@router.get("/account_balance", response_model=List[AccountBalanceOut])
def get_account_balances(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(JournalAccountBalance).filter(JournalAccountBalance.user_id == user.id).order_by(JournalAccountBalance.date.asc(), JournalAccountBalance.id.asc()).all()

@router.post("/account_balance", response_model=AccountBalanceOut)
def create_account_balance(data: AccountBalanceCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    balance = JournalAccountBalance(
        user_id=user.id,
        date=data.date,
        balance=data.balance,
        notes=data.notes or ""
    )
    db.add(balance)
    db.commit()
    db.refresh(balance)
    return balance

@router.delete("/account_balance/{balance_id}")
def delete_account_balance(balance_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    balance = db.query(JournalAccountBalance).filter(JournalAccountBalance.id == balance_id, JournalAccountBalance.user_id == user.id).first()
    if not balance:
        raise HTTPException(status_code=404, detail="Account balance entry not found")
    db.delete(balance)
    db.commit()
    return {"success": True, "message": "Account balance entry deleted successfully"}

# ── Market Events ─────────────────────────────────────────────

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.dirname(CURRENT_DIR)
CACHE_FILE = os.path.join(BACKEND_DIR, "last_calendar_fetch.json")
_cache_file_lock = threading.Lock()
_global_fetch_lock = threading.Lock()
CALENDAR_SYNC_TTL_SECONDS = 21600
CALENDAR_RETRY_TTL_SECONDS = 300
FF_CALENDAR_FEED_KEY = "ff_calendar:feed"
FF_CALENDAR_BACKOFF_KEY = "ff_calendar:backoff"


def _read_cache_unlocked() -> dict:
    if not os.path.exists(CACHE_FILE):
        return {}
    try:
        with open(CACHE_FILE, "r") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _write_cache_unlocked(data: dict) -> None:
    try:
        with open(CACHE_FILE, "w") as f:
            json.dump(data, f)
    except Exception:
        pass


def should_sync_calendar(user_id: int) -> bool:
    if redis_client:
        try:
            return not bool(redis_client.get(f"calendar_sync:{user_id}"))
        except Exception:
            pass
    with _cache_file_lock:
        data = _read_cache_unlocked()
        users = data.get("users") if isinstance(data.get("users"), dict) else data
        last_fetch = users.get(str(user_id)) or 0
        return (time.time() - last_fetch) > CALENDAR_SYNC_TTL_SECONDS


def update_sync_timestamp(user_id: int, success: bool = True):
    if redis_client:
        try:
            ttl = CALENDAR_SYNC_TTL_SECONDS if success else CALENDAR_RETRY_TTL_SECONDS
            redis_client.set(f"calendar_sync:{user_id}", str(time.time()), ex=ttl)
            return
        except Exception:
            pass
    t = time.time() if success else (time.time() - CALENDAR_SYNC_TTL_SECONDS + CALENDAR_RETRY_TTL_SECONDS)
    with _cache_file_lock:
        data = _read_cache_unlocked()
        users = data.get("users")
        if not isinstance(users, dict):
            users = {}
        users[str(user_id)] = t
        data["users"] = users
        data.pop("last_fetch", None)
        _write_cache_unlocked(data)


def _get_cached_global_feed(now: float) -> tuple[bool, Optional[list]]:
    """Return (hit, events_or_None). hit=True means feed is cached or backed off."""
    if redis_client:
        try:
            cached = redis_client.get(FF_CALENDAR_FEED_KEY)
            if cached:
                parsed = json.loads(cached)
                if isinstance(parsed, list):
                    return True, parsed
            if redis_client.get(FF_CALENDAR_BACKOFF_KEY):
                return True, None
        except Exception:
            pass

    with _cache_file_lock:
        data = _read_cache_unlocked()
        feed = data.get("global_feed")
        if isinstance(feed, dict):
            if now < feed.get("backoff_until", 0):
                return True, None
            events = feed.get("events")
            fetched_at = feed.get("ts", 0)
            if isinstance(events, list) and (now - fetched_at) <= CALENDAR_SYNC_TTL_SECONDS:
                return True, events
    return False, None


def _store_global_feed(now: float, events_data: Optional[list]) -> None:
    if redis_client:
        try:
            if events_data is not None:
                redis_client.set(FF_CALENDAR_FEED_KEY, json.dumps(events_data), ex=CALENDAR_SYNC_TTL_SECONDS)
                redis_client.delete(FF_CALENDAR_BACKOFF_KEY)
            else:
                redis_client.set(FF_CALENDAR_BACKOFF_KEY, "1", ex=CALENDAR_RETRY_TTL_SECONDS)
            return
        except Exception:
            pass

    with _cache_file_lock:
        data = _read_cache_unlocked()
        if events_data is not None:
            data["global_feed"] = {"ts": now, "backoff_until": 0, "events": events_data}
        else:
            prev_feed = data.get("global_feed") if isinstance(data.get("global_feed"), dict) else {}
            data["global_feed"] = {
                "ts": prev_feed.get("ts", 0),
                "backoff_until": now + CALENDAR_RETRY_TTL_SECONDS,
                "events": prev_feed.get("events"),
            }
        _write_cache_unlocked(data)


def _fetch_global_calendar_events() -> Optional[list]:
    """Fetch Forex Factory feed once globally across all users with backoff on upstream failure."""
    now = time.time()
    hit, cached = _get_cached_global_feed(now)
    if hit:
        return cached

    with _global_fetch_lock:
        now = time.time()
        hit, cached = _get_cached_global_feed(now)
        if hit:
            return cached

        url = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
        headers = {"User-Agent": "Mozilla/5.0"}
        try:
            response = requests.get(url, headers=headers, timeout=5)
            if response.status_code == 200:
                events_data = response.json()
                _store_global_feed(now, events_data)
                print("Forex calendar synced successfully.")
                return events_data
            if response.status_code == 429:
                print("Forex calendar sync rate limited (HTTP 429). Backing off for 5 minutes.")
            else:
                print(f"Forex calendar sync failed with status code {response.status_code}. Backing off for 5 minutes.")
        except Exception as e:
            print(f"Error syncing forex calendar: {e}")

        _store_global_feed(now, None)
        return None


def sync_forex_calendar(db: Session, user_id: int):
    events_data = _fetch_global_calendar_events()
    if events_data is None:
        update_sync_timestamp(user_id, success=False)
        return

    feed_dates = set()
    existing_by_key = {
        (ev.date, ev.title): ev
        for ev in db.query(JournalMarketEvent).filter(
            JournalMarketEvent.user_id == user_id
        ).all()
    }
    for item in events_data:
        date_iso = item.get("date", "")
        if not date_iso:
            continue

        try:
            dt = datetime.datetime.fromisoformat(date_iso)
            date_str = dt.strftime("%Y-%m-%d")
            time_str = dt.strftime("%I:%M%p").lower()
            if time_str.startswith("0"):
                time_str = time_str[1:]
        except Exception:
            date_str = date_iso.split("T")[0]
            time_str = "All Day"

        feed_dates.add(date_str)

        title = item.get("title", "Unknown Event")
        category = item.get("country", "USD")
        impact = item.get("impact", "High")
        forecast = item.get("forecast", "")
        previous = item.get("previous", "")

        key = (date_str, title)
        duplicate = existing_by_key.get(key)

        if duplicate:
            duplicate.time = time_str
            duplicate.category = category
            duplicate.impact = impact
            duplicate.forecast = forecast
            duplicate.previous = previous
        else:
            new_event = JournalMarketEvent(
                user_id=user_id,
                date=date_str,
                time=time_str,
                title=title,
                category=category,
                impact=impact,
                actual="",
                forecast=forecast,
                previous=previous,
                notes="Auto-Fetched"
            )
            db.add(new_event)
            existing_by_key[key] = new_event

    if feed_dates:
        db.query(JournalMarketEvent).filter(
            JournalMarketEvent.user_id == user_id,
            JournalMarketEvent.notes == "Auto-Fetched",
            ~JournalMarketEvent.date.in_(feed_dates),
        ).delete(synchronize_session=False)

    db.commit()
    update_sync_timestamp(user_id, success=True)

@router.get("/market_events", response_model=List[MarketEventOut])
def get_market_events(
    category: Optional[str] = None,
    impact: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if should_sync_calendar(user.id):
        sync_forex_calendar(db, user.id)


    query = db.query(JournalMarketEvent).filter(JournalMarketEvent.user_id == user.id)
    if category:
        query = query.filter(JournalMarketEvent.category == category)
    if impact:
        query = query.filter(JournalMarketEvent.impact == impact)
    if date_from:
        query = query.filter(JournalMarketEvent.date >= date_from)
    if date_to:
        query = query.filter(JournalMarketEvent.date <= date_to)
        
    return query.order_by(JournalMarketEvent.date.desc(), JournalMarketEvent.time.desc()).all()

@router.post("/market_events", response_model=MarketEventOut)
def create_market_event(data: MarketEventCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # Duplicate check: skip if same date + title already exists for this user
    duplicate = db.query(JournalMarketEvent).filter(
        JournalMarketEvent.user_id == user.id,
        JournalMarketEvent.date == data.date,
        JournalMarketEvent.title == data.title
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="Duplicate event already exists.")

    event = JournalMarketEvent(
        user_id=user.id,
        date=data.date,
        time=data.time or "",
        title=data.title,
        category=data.category or "",
        impact=data.impact or "",
        actual=data.actual or "",
        forecast=data.forecast or "",
        previous=data.previous or "",
        notes=data.notes or ""
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return event

@router.put("/market_events/{event_id}", response_model=MarketEventOut)
def update_market_event(event_id: int, data: MarketEventUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    event = db.query(JournalMarketEvent).filter(JournalMarketEvent.id == event_id, JournalMarketEvent.user_id == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Market event not found.")
        
    if data.date is not None:
        event.date = data.date
    if data.time is not None:
        event.time = data.time or ""
    if data.title is not None:
        event.title = data.title
    if data.category is not None:
        event.category = data.category or ""
    if data.impact is not None:
        event.impact = data.impact or ""
    if data.actual is not None:
        event.actual = data.actual or ""
    if data.forecast is not None:
        event.forecast = data.forecast or ""
    if data.previous is not None:
        event.previous = data.previous or ""
    if data.notes is not None:
        event.notes = data.notes or ""

    db.commit()
    db.refresh(event)
    return event

@router.delete("/market_events/{event_id}")
def delete_market_event(event_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    event = db.query(JournalMarketEvent).filter(JournalMarketEvent.id == event_id, JournalMarketEvent.user_id == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Market event not found.")
    db.delete(event)
    db.commit()
    return {"success": True, "message": "Event deleted successfully."}

@router.delete("/market_events")
def clear_market_events(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(JournalMarketEvent).filter(JournalMarketEvent.user_id == user.id).delete()
    db.commit()
    update_sync_timestamp(user.id, success=True)
    return {"success": True, "message": "All market events cleared successfully."}

# ── Bulk Rule Checks Audits ───────────────────────────────────

@router.get("/rule_checks", response_model=List[RuleCheckOut])
def get_rule_checks(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(JournalRuleCheck).join(JournalTrade).filter(JournalTrade.user_id == user.id).order_by(JournalRuleCheck.created_at.desc()).all()

def apply_rule_checks_to_trade(
    db: Session,
    user_id: int,
    trade: JournalTrade,
    date_str: str,
    checks: list,
) -> tuple[int, int]:
    """Replace rule compliance checks for a trade and keep Rule and trade counters synced."""
    followed = 0
    broken = 0

    existing_checks = db.query(JournalRuleCheck).filter(JournalRuleCheck.trade_id == trade.id).all()
    if existing_checks:
        prev_rule_ids = {c.rule_id for c in existing_checks}
        prev_rules = {
            r.id: r
            for r in db.query(Rule).filter(Rule.user_id == user_id, Rule.id.in_(prev_rule_ids)).all()
        }
        for prev in existing_checks:
            prev_rule = prev_rules.get(prev.rule_id)
            if prev_rule:
                prev_rule.times_checked = max(0, (prev_rule.times_checked or 0) - 1)
                if not prev.was_followed:
                    prev_rule.times_broken = max(0, (prev_rule.times_broken or 0) - 1)
        db.query(JournalRuleCheck).filter(JournalRuleCheck.trade_id == trade.id).delete()

    requested_rule_ids = {c.rule_id for c in checks}
    rules_by_id = (
        {
            r.id: r
            for r in db.query(Rule).filter(
                Rule.user_id == user_id,
                Rule.id.in_(requested_rule_ids),
            ).all()
        }
        if requested_rule_ids
        else {}
    )

    for check in checks:
        rule = rules_by_id.get(check.rule_id)
        if not rule:
            continue

        db.add(JournalRuleCheck(
            trade_id=trade.id,
            rule_id=check.rule_id,
            was_followed=check.was_followed,
            date=date_str
        ))

        rule.times_checked = (rule.times_checked or 0) + 1
        if not check.was_followed:
            broken += 1
            rule.times_broken = (rule.times_broken or 0) + 1
        else:
            followed += 1

    trade.rules_followed_count = followed
    trade.rules_broken_count = broken
    return followed, broken


@router.post("/rule_checks/bulk")
def bulk_rule_checks(data: RuleCheckBulk, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    trade = db.query(JournalTrade).filter(JournalTrade.id == data.trade_id, JournalTrade.user_id == user.id).first()
    if not trade:
        raise HTTPException(status_code=404, detail="Trade not found.")

    from routers.journal_trades import sync_journal_trade_to_platform
    try:
        followed, broken = apply_rule_checks_to_trade(db, user.id, trade, data.date, data.checks)
        sync_journal_trade_to_platform(trade, user, db, commit=False)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"success": True, "followed": followed, "broken": broken}
