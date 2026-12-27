from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session
from database import get_db
from models import ChatMessage, Trade, JournalTrade, Profile, User
from schemas import ChatMessageCreate, ChatMessageOut, VoiceCoachResponse
from dependencies import get_current_user
from scoring import get_emotion_risk
from typing import List
from pydantic import BaseModel
from google import genai
from google.genai import types
from dotenv import load_dotenv
import datetime
import json
import os
import re

load_dotenv()

router = APIRouter(prefix="/coach", tags=["AI Coach"])

class PreTradeRequest(BaseModel):
    emotion: str
    confidence: int
    revenge_urge: bool
    setup_validated: bool

class PreTradeResponse(BaseModel):
    approved: bool
    block_reasons: List[str]
    ai_assessment: str

def build_system_prompt(trades, profile, journal_trades=None, mode="chat"):
    win_rate = (sum(1 for t in trades if t.outcome == "win") / len(trades) * 100) if trades else 0
    recent = trades[-5:] if len(trades) >= 5 else trades
    discipline_score = trades[-1].discipline_score if trades else 100

    prompt = f"""You are BehaviorEdge AI — a behavioral risk regulation coach for traders.
You ONLY help traders understand and correct psychological biases and risk management violations.
You NEVER give trading signals, price targets, or financial advice.

TRADER PROFILE:
- Capital: ${profile.capital if profile else 'N/A'}
- Risk per trade: {profile.risk_percent if profile else 'N/A'}%
- Max daily loss: ${profile.daily_max_loss if profile else 'N/A'}
- Style: {profile.trading_style if profile else 'N/A'}

CURRENT STATE:
- Discipline Score: {discipline_score}/100
- Total Trades: {len(trades)} | Win Rate: {win_rate:.1f}%

RECENT TRADES (last 5):"""

    for i, t in enumerate(recent):
        prompt += f"\n  Trade {i+1}: {t.outcome.upper()} | {t.emotion_before}→{t.emotion_after} | Rules: {t.rule_followed} | RDI: {t.rdi:.2f} | P&L: ${t.pnl_amount:.2f}"

    if journal_trades:
        prompt += "\n\nRECENT JOURNAL DETAILS (setups, mistakes, R:R):"
        for jt in journal_trades[-8:]:
            prompt += (
                f"\n  {jt.date} {jt.pair_instrument} ({jt.direction}, {jt.session or 'N/A'}) "
                f"| Setup: {jt.setup_type or 'N/A'} | {jt.outcome} (${jt.net_pnl_usd:.2f}) "
                f"| R:R {jt.planned_rr}->{jt.actual_rr} | Mistakes: {jt.mistakes} | Emotions: {jt.emotion_before}->{jt.emotion_after}"
            )

    if mode == "pre_trade":
        prompt += "\n\nTrader is about to enter a trade. Assess their psychological readiness based on their current state and history. Be direct and specific. Max 120 words."
    elif mode == "post_trade":
        prompt += "\n\nTrader just completed a trade. Give specific behavioral feedback. Be firm but constructive. Max 120 words."
    elif mode == "voice":
        prompt += (
            "\n\nRespond as a concise, calm spoken behavioral coach talking with the trader over voice. "
            "Stay focused on psychology and discipline. Never give trading signals. "
            "Keep your reply under 85 words, conversational, and do not use markdown formatting, asterisks, or bullet lists."
        )
    else:
        prompt += "\n\nRespond as a behavioral coach. Stay focused on psychology and discipline. Never give trading signals. Be concise."

    return prompt


MAX_VOICE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_AUDIO_MIME_TYPES = {
    "audio/webm",
    "audio/ogg",
    "audio/mp4",
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/aac",
}


class VoiceTurnOutput(BaseModel):
    transcript: str
    reply: str


def _load_coach_context(db: Session, user_id: int):
    trades = db.query(Trade).filter(Trade.user_id == user_id).order_by(Trade.timestamp.asc()).all()
    journal_trades = db.query(JournalTrade).filter(JournalTrade.user_id == user_id).order_by(JournalTrade.date.asc(), JournalTrade.id.asc()).all()
    profile = db.query(Profile).filter(Profile.user_id == user_id).first()
    history = db.query(ChatMessage).filter(ChatMessage.user_id == user_id).order_by(ChatMessage.id.desc()).limit(10).all()
    return trades, journal_trades, profile, list(reversed(history))


def _parse_voice_payload(raw_text: str) -> dict:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE | re.DOTALL).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return {
                "transcript": str(parsed.get("transcript", "")).strip(),
                "reply": str(parsed.get("reply", "")).strip(),
            }
    except (ValueError, TypeError):
        pass
    return {
        "transcript": "[Voice message]" if cleaned else "",
        "reply": cleaned,
    }


def get_gemini_voice_response(system_prompt: str, audio_bytes: bytes, mime_type: str, history=None) -> dict:
    """Send user audio directly to Gemini and return structured transcript + spoken reply."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="AI Coach unavailable: No API key configured.")

    client = genai.Client(api_key=api_key)
    contents = []
    if history:
        for msg in history[-6:]:
            role = "user" if msg.role == "user" else "model"
            contents.append(types.Content(role=role, parts=[types.Part(text=msg.content)]))

    voice_instruction = (
        "Listen to the trader's audio message. Return JSON with two fields: "
        "`transcript` (accurate verbatim transcription of what the trader said; empty string if silent or unintelligible) "
        "and `reply` (your concise spoken behavioral coaching response)."
    )
    contents.append(
        types.Content(
            role="user",
            parts=[
                types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
                types.Part(text=voice_instruction),
            ],
        )
    )

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                response_mime_type="application/json",
                response_schema=VoiceTurnOutput,
            ),
            contents=contents,
        )
        return _parse_voice_payload(getattr(response, "text", "") or "")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Voice coaching request failed: {str(e)}")

def get_gemini_response(system_prompt: str, user_message: str, history=None):
    try:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            return "AI Coach unavailable: No API key configured."

        client = genai.Client(api_key=api_key)
        contents = []
        if history:
            for msg in history[-6:]:
                role = "user" if msg.role == "user" else "model"
                contents.append(types.Content(role=role, parts=[types.Part(text=msg.content)]))
        contents.append(types.Content(role="user", parts=[types.Part(text=user_message)]))

        response = client.models.generate_content(
            model="gemini-2.5-flash",
            config=types.GenerateContentConfig(system_instruction=system_prompt),
            contents=contents,
        )
        return response.text
    except Exception as e:
        return f"AI Coach unavailable: {str(e)}"

@router.post("/pre-trade", response_model=PreTradeResponse)
def pre_trade_check(data: PreTradeRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    trades = db.query(Trade).filter(Trade.user_id == user.id).order_by(Trade.timestamp.asc()).all()
    journal_trades = db.query(JournalTrade).filter(JournalTrade.user_id == user.id).order_by(JournalTrade.date.asc(), JournalTrade.id.asc()).all()
    profile = db.query(Profile).filter(Profile.user_id == user.id).first()

    block_reasons = []

    # 1. Emotional state risk
    emotion_risk = get_emotion_risk(data.emotion)
    if emotion_risk in ["high", "very_high"]:
        block_reasons.append(f"Emotional state ({data.emotion}) is high risk")

    # 2. Revenge trading intent
    if data.revenge_urge:
        block_reasons.append("Revenge trading intent detected")

    # 3. Low confidence in setup
    if data.confidence < 4:
        block_reasons.append(f"Low setup confidence ({data.confidence}/10) — minimum is 4")

    # 4. Setup not validated
    if not data.setup_validated:
        block_reasons.append("Setup criteria not fully validated")

    # 5. Daily loss limit reached
    if profile and profile.daily_max_loss > 0:
        today = datetime.datetime.utcnow().date()
        today_trades = [t for t in trades if t.timestamp.date() == today]
        net_pnl = sum(t.pnl_amount for t in today_trades)
        effective_loss = max(0, -net_pnl)
        if effective_loss >= profile.daily_max_loss:
            block_reasons.append(f"Daily loss limit reached (${effective_loss:.2f} / ${profile.daily_max_loss:.2f})")

    # 6. Consecutive losses today
    today = datetime.datetime.utcnow().date()
    today_trades_list = [t for t in trades if t.timestamp.date() == today]
    if len(today_trades_list) >= 2 and all(t.outcome == "loss" for t in today_trades_list[-2:]):
        block_reasons.append("2 consecutive losses today — cooldown recommended")

    # Build AI message
    recent_outcomes = [t.outcome for t in trades[-3:]]
    recent_losses = recent_outcomes.count("loss")
    user_msg = (
        f"Pre-trade state: emotion={data.emotion}, confidence={data.confidence}/10, "
        f"setup_validated={data.setup_validated}, revenge_urge={data.revenge_urge}, "
        f"recent_losses_in_last_3_trades={recent_losses}. "
        f"Flags raised: {block_reasons if block_reasons else 'None'}. "
        f"Give a direct, focused readiness assessment."
    )

    system = build_system_prompt(trades, profile, journal_trades=journal_trades, mode="pre_trade")
    ai_assessment = get_gemini_response(system, user_msg)

    return PreTradeResponse(
        approved=len(block_reasons) == 0,
        block_reasons=block_reasons,
        ai_assessment=ai_assessment,
    )

@router.post("/chat", response_model=ChatMessageOut)
def chat(data: ChatMessageCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    trades, journal_trades, profile, history = _load_coach_context(db, user.id)

    save_user_msg = ChatMessage(user_id=user.id, role="user", content=data.content)
    db.add(save_user_msg)
    db.commit()

    system = build_system_prompt(trades, profile, journal_trades=journal_trades, mode="chat")
    response_text = get_gemini_response(system, data.content, history)

    save_ai_msg = ChatMessage(user_id=user.id, role="assistant", content=response_text)
    db.add(save_ai_msg)
    db.commit()
    db.refresh(save_ai_msg)
    return save_ai_msg


@router.post("/voice", response_model=VoiceCoachResponse)
def voice_chat(
    audio: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    raw_type = audio.content_type or "audio/webm"
    mime_type = raw_type.split(";")[0].strip().lower()
    if mime_type not in ALLOWED_AUDIO_MIME_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported audio format: {mime_type}")

    audio_bytes = audio.file.read(MAX_VOICE_BYTES + 1)
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Audio recording is empty.")
    if len(audio_bytes) > MAX_VOICE_BYTES:
        raise HTTPException(status_code=413, detail="Audio recording exceeds the 5 MB limit.")

    trades, journal_trades, profile, history = _load_coach_context(db, user.id)
    system = build_system_prompt(trades, profile, journal_trades=journal_trades, mode="voice")
    result = get_gemini_voice_response(system, audio_bytes, mime_type, history)

    transcript = result.get("transcript", "").strip()
    reply = result.get("reply", "").strip()
    if not transcript:
        raise HTTPException(status_code=400, detail="Could not hear clear speech. Please try again.")
    if not reply:
        reply = "I heard you. Could you repeat what you want me to review?"

    user_msg = ChatMessage(user_id=user.id, role="user", content=transcript)
    ai_msg = ChatMessage(user_id=user.id, role="assistant", content=reply)
    db.add(user_msg)
    db.add(ai_msg)
    db.commit()
    db.refresh(user_msg)
    db.refresh(ai_msg)
    return VoiceCoachResponse(user_message=user_msg, assistant_message=ai_msg)

@router.get("/history", response_model=List[ChatMessageOut])
def get_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(ChatMessage).filter(
        ChatMessage.user_id == user.id
    ).order_by(ChatMessage.timestamp.asc()).limit(50).all()

@router.delete("/history")
def clear_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(ChatMessage).filter(ChatMessage.user_id == user.id).delete()
    db.commit()
    return {"message": "Chat history cleared"}
