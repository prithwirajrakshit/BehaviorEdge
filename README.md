# BehaviorEdge — AI Behavioral Risk Regulation Platform for Traders

BehaviorEdge is a full-stack trading psychology journal and behavioral risk regulation platform. It enforces pre-trade discipline gates, scores emotional and risk adherence, syncs trade history atomically across behavioral and journal analytics, and provides multilingual text and voice AI coaching.

---

## Architecture Overview

```mermaid
graph TD
    A["React Client (Vercel)"] <-->|"HTTPS JSON / Bearer JWT"| B["FastAPI API (Render)"]
    A <-->|"Auth / OAuth / Recovery"| S["Supabase Auth"]
    B <-->|"SQLAlchemy ORM"| C["Supabase PostgreSQL"]
    B <-->|"JWKS / Token Grant"| S
    B <-->|"Chat & Voice Audio"| D["Google Gemini API"]
    B <-->|"Multilingual Neural TTS"| V["Sarvam AI API"]
    B <-->|"Shared 6h Feed Cache"| F["Forex Factory JSON Feed"]
    B <-.->|"Optional Cache / Rate Limits"| R["Redis (In-Memory Fallback)"]
```

### Stack Summary
- **Frontend Client (`frontend/`, hosted on `behavior-edge.vercel.app`):** React 19, Vite 7, Tailwind CSS 4, Lucide React, Recharts, PapaParse, SheetJS (`xlsx`), `@supabase/supabase-js`, Axios.
- **Backend API (`backend/`, hosted on `behavioredge.onrender.com`):** FastAPI, Uvicorn, SQLAlchemy 2 ORM, Pydantic v2, `python-jose` (ES256/RS256 JWKS + HS256 JWT), `passlib` (`Argon2id` + legacy `bcrypt`), `httpx`, `google-genai`, `GZipMiddleware`.
- **Database & Auth:** Supabase Auth (Email/Password, Google OAuth, native recovery links, server-side username sign-in) + Supabase PostgreSQL (`ap-south-1`, with local SQLite fallback in dev/tests).

---

## Core Features

### 1. Authentication, Profile & Security
- **Supabase Hybrid Auth (`backend/dependencies.py`, `backend/routers/auth.py`):**
  - Sign-up preserves chosen usernames via Supabase `user_metadata.username` during automatic local user provisioning and case-insensitive username deduplication.
  - Username sign-in runs server-side via `POST /auth/username-login` (exchanging credentials with Supabase Auth without exposing user email addresses to unauthenticated callers).
  - Profile password updates (`Profile.jsx`) verify current credentials and update Supabase Auth directly.
  - Local auth fallback endpoints hash passwords with **Argon2id** (`$argon2id$`) and automatically upgrade legacy `bcrypt` hashes on login.
- **Abuse & API Protection (`backend/main.py`, `backend/redis_client.py`):**
  - Sliding-window IP rate limiting on auth endpoints (`10 req/min`) and AI Coach endpoints (`/coach/chat`, `/coach/voice`, `/coach/pre-trade` at `15 req/min`), with Redis support and automatic in-memory fallback.
  - `CORSMiddleware` wraps security middleware so `429` rate-limit responses carry proper CORS headers and `Retry-After`.
  - Per-user+IP 5-attempt login lockout (`15 minutes`) using rightmost proxy-safe IP resolution (`get_client_ip`).
- **Trader Profile (`Profile.jsx`, `backend/routers/profile.py`):**
  - Editable session username, bio, trading experience level, risk settings (`capital`, `risk_percent`, `daily_max_loss`, `trading_style`), and `320px` client-resized WebP/JPEG avatars stored as data URLs in PostgreSQL with `onError` initials fallback across Profile and Sidebar `SESSION`.

### 2. Pre-Trade Gate & Behavioral Scoring (`TradeLogger.jsx`, `backend/scoring.py`)
- Evaluates active trading rules checklist, emotional risk tier, confidence (`1–10`), revenge-trading urge, daily max-loss status, and 2-consecutive-loss cooldown before unlocking trade entry.
- Computes Risk Deviation Index (**RDI**), Emotional Volatility Index (**EVI**), rolling 20-trade **Discipline Score**, and behavioral bias flags (`Revenge Trading`, `Overconfidence`, `Emotional Risk`, `Overtrading`).
- Journal and Pre-Trade Gate saves, edits, rule compliance checks, and deletes run in single atomic database transactions (`journal_trades.py`, `trades.py`, `journal_elements.py`).

### 3. Trading Journal Workspace (`JournalWorkspace.jsx`)
- **Trades Log & Statement Importer (`AllTradesTable.jsx`):** Multi-filter trade table with paginated directory, CSV export, optimistic delete/clear-all, Delta Exchange `.csv` import, and Dhan `.xls`/`.xlsx` importer with proportional segment fee distribution (`Equity`, `Futures & Options`, `Commodities`, `Currency`).
- **Add / Edit Trade (`AddTradeForm.jsx`):** Weighted confluence scoring, mistake tracking, signed `Actual R:R` (`computeActualRR`) calculated from the trader's planned risk while preserving historical R:R on edit, and atomic rule-check compliance submission.
- **Analytics & Planning Views:** Performance Dashboard (`DashboardView.jsx` drawdown, cumulative/daily PnL, session win rates, setup breakdown), `MistakesView`, `RulesView` (optimistic toggle/delete), `GoalsView`, `WeeklyCalendar`, `WeeklyReview`, `GalleryView` (lazy-loaded screenshots), `CalculatorView` (asset-aware lot/contract sizing for Forex, Gold, Crypto), and `FFCalendarView` (IST/EST conversion backed by a shared global 6-hour Forex Factory feed cache).

### 4. AI Behavioral & Voice Coach (`AICoach.jsx`, `useVoiceCoach.js`, `backend/routers/coach.py`)
- Grounded in the trader's live profile, behavioral `Trade` metrics, and recent `JournalTrade` setups/mistakes/R:R.
- **Multilingual Voice + Text:** Accepts recorded audio (`audio/webm`, `ogg`, `mp4`, `mpeg`, `wav`, `aac` up to 5 MB), transcribes and responds via Gemini (`gemini-2.5-flash` with fallback models) in English, Hindi, Hinglish, or Bengali, and synthesizes natural Male/Female speech via **Sarvam AI** (`bulbul:v3`) with Gemini neural TTS fallback.
- Includes skeleton history loading, autoplay-unlocked Web Audio playback, and tap-to-play mobile fallback.

---

## Database Schema (`backend/models.py`)

Managed by SQLAlchemy ORM with startup schema column migrations in `backend/main.py`:

| Table | Purpose |
|---|---|
| `users` | Account identity, `supabase_id`, `avatar_url`, profile bio/links, optional local hash & OTP fields |
| `profiles` | Capital, risk percentage per trade, daily max loss, trading style |
| `trades` | Behavioral risk ledger (`rdi`, `evi`, `discipline_score`, `violations`, linked `journal_trade_id`) |
| `journal_trades` | Detailed execution log (`pair_instrument`, setups, confluences, mistakes, fees, net PnL, R:R) |
| `rules` | User-defined trading rules, active state, `times_checked`, `times_broken` |
| `journal_rule_checks` | Per-trade rule compliance audit rows (`trade_id`, `rule_id`, `was_followed`) |
| `chat_messages` | AI Behavioral & Voice Coach conversation history |
| `journal_daily_notes` | Daily pre-market bias, key levels, post-session reflection |
| `journal_weekly_goals` | Weekly P&L/win-rate targets, lessons, and review status |
| `journal_account_balances` | Account balance snapshots over time |
| `journal_market_events` | Synced Forex Factory weekly macro calendar + user custom events |

---

## Local Development & Verification

### 1. Backend Setup (`backend/`)
```bash
cd backend
python -m venv venv
venv\Scripts\activate      # Windows
# source venv/bin/activate # macOS/Linux
pip install -r requirements.txt
uvicorn main:app --reload
```

Required / supported backend environment variables (`backend/.env` or hosting provider):
- `DATABASE_URL` — PostgreSQL connection string (defaults to local SQLite `sqlite:///./behavioredge.db` if omitted)
- `ENV` — `development` or `production`
- `SECRET_KEY` — JWT signing key (required when `ENV=production`)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY` — Google Gemini API key for chat, pre-trade gate, voice coaching, and fallback TTS
- `SARVAM_API_KEY` — Sarvam AI key for natural English/Hindi/Bengali voice synthesis
- `REDIS_URL` — Optional Redis URL for shared rate limiting and calendar feed caching (falls back to in-memory/file storage)
- `GOOGLE_CLIENT_ID`, `RESEND_API_KEY` — Optional Google token / legacy email config

Run backend unit & API tests (isolated temp SQLite + mocked external APIs):
```bash
cd backend
.\venv\Scripts\python.exe -m unittest discover -s tests -v
```

### 2. Frontend Setup (`frontend/`)
```bash
cd frontend
npm install
npm run dev
```

Frontend environment variables (`frontend/.env`):
- `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` — Supabase project credentials for browser auth
- `VITE_GOOGLE_CLIENT_ID` — Google OAuth client ID
- `VITE_API_BASE` — Optional backend override (defaults to `http://localhost:8000` on localhost and `https://behavioredge.onrender.com` otherwise)

Run frontend tests, linter, and production build:
```bash
cd frontend
npm test -- --run
npm run lint
npm run build
```
