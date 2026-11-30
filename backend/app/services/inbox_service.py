from __future__ import annotations

import asyncio
import json
import logging
import random
import re
from datetime import timedelta
from typing import Any, Optional

import httpx
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.db import SessionLocal
from app.models import AppSetting, DemoSite, Dialog, Lead, Message, OutreachLead, TgAccount, User, utcnow
from app.services.account_pool import account_pool
from app.services.billing import check_and_spend
from app.services.ai_router import ask_ai

logger = logging.getLogger(__name__)

DEAL_TRIGGERS = [
    "цена", "стоимост", "сколько стоит", "прайс", "бюджет",
    "созвон", "созвониться", "встреч", "обсудить", "позвонить",
    "договор", "заказ", "купить", "готов работать", "бриф", "тз",
]

DEMO_NEGATIVE_PATTERNS = (
    "не надо", "не нужно", "не интересно", "не интересует",
    "без демо", "не присылай", "не скидывай", "не отправляй",
    "спам", "отстань", "удалите",
)

DEMO_NOUN_KEYWORDS = (
    "демо", "demo", "макет", "прототип", "концепт", "пример", "образц", "вариант",
)

DEMO_ACTION_KEYWORDS = (
    "покажи", "покажите", "скинь", "скиньте", "пришли", "пришлите",
    "отправь", "отправьте", "сбрось", "сбросьте", "посмотреть", "глянуть", "ссылк",
)


class InboxService:
    """Unified Inbox service coordinating cross-account dialogues and AI closing assistant."""

    DEMO_REPLY_DELAY_MIN_SEC = 45.0
    DEMO_REPLY_DELAY_MAX_SEC = 180.0

    def __init__(self) -> None:
        self._pending_demo_dialogs: set[str] = set()
        self._scheduler_task: asyncio.Task | None = None

    async def get_ai_settings(self, session: AsyncSession) -> dict[str, Any]:
        """Load AI Inbox assistant settings from AppSetting with safe defaults."""
        defaults: dict[str, Any] = {
            "demo_delay_min": int(self.DEMO_REPLY_DELAY_MIN_SEC),
            "demo_delay_max": int(self.DEMO_REPLY_DELAY_MAX_SEC),
            "tone": "friendly",
            "stop_words": [],
            "portfolio_url": settings.telegram_portfolio_url or "",
            "typing_enabled": True,
        }
        row = await session.get(AppSetting, "ai_inbox_settings")
        if row and row.value:
            try:
                parsed = json.loads(row.value)
                if isinstance(parsed, dict):
                    defaults.update({k: v for k, v in parsed.items() if v is not None})
            except Exception:
                pass
        return defaults

    async def save_ai_settings(self, session: AsyncSession, payload: dict[str, Any]) -> dict[str, Any]:
        """Persist AI Inbox assistant settings to AppSetting."""
        current = await self.get_ai_settings(session)
        if "demo_delay_min" in payload and payload["demo_delay_min"] is not None:
            current["demo_delay_min"] = max(5, min(900, int(payload["demo_delay_min"])))
        if "demo_delay_max" in payload and payload["demo_delay_max"] is not None:
            current["demo_delay_max"] = max(current["demo_delay_min"], min(1800, int(payload["demo_delay_max"])))
        if "tone" in payload and payload["tone"] in ("friendly", "expert", "short"):
            current["tone"] = payload["tone"]
        if "stop_words" in payload and isinstance(payload["stop_words"], list):
            current["stop_words"] = [str(w).strip().lower() for w in payload["stop_words"] if str(w).strip()]
        if "portfolio_url" in payload and payload["portfolio_url"] is not None:
            current["portfolio_url"] = str(payload["portfolio_url"]).strip()
        if "typing_enabled" in payload and payload["typing_enabled"] is not None:
            current["typing_enabled"] = bool(payload["typing_enabled"])

        row = await session.get(AppSetting, "ai_inbox_settings")
        if row is None:
            row = AppSetting(key="ai_inbox_settings", value=json.dumps(current, ensure_ascii=False))
            session.add(row)
        else:
            row.value = json.dumps(current, ensure_ascii=False)
        await session.commit()
        return current

    def check_stop_words(self, text: str, stop_words: list[str] | None) -> bool:
        if not stop_words or not text:
            return False
        lower = text.lower()
        return any(sw in lower for sw in stop_words if sw)

    def check_deal_signals(self, text: str) -> bool:
        """Analyzes text for commercial buying intent and deal closing signals."""
        lower = text.lower()
        return any(trigger in lower for trigger in DEAL_TRIGGERS)

    def is_demo_request(self, text: str) -> bool:
        """Return True if the client is asking to see a demo / example / prototype."""
        lower = (text or "").strip().lower()
        if not lower:
            return False
        if any(neg in lower for neg in DEMO_NEGATIVE_PATTERNS):
            return False
        has_noun = any(kw in lower for kw in DEMO_NOUN_KEYWORDS)
        has_action = any(kw in lower for kw in DEMO_ACTION_KEYWORDS)
        if has_noun:
            return True
        if has_action and (len(lower) <= 80 or "сайт" in lower or "работ" in lower):
            return True
        return False

    def get_demo_delay_seconds(self, ai_settings: dict[str, Any] | None = None) -> float:
        """Random human-like delay (seconds) before sending a requested demo."""
        low = float((ai_settings or {}).get("demo_delay_min", self.DEMO_REPLY_DELAY_MIN_SEC))
        high = float((ai_settings or {}).get("demo_delay_max", self.DEMO_REPLY_DELAY_MAX_SEC))
        if high < low:
            high = low
        return random.uniform(low, high)

    @staticmethod
    def _clean_url_punctuation(text: str, url: str) -> str:
        if not url or url not in text:
            return text
        return re.sub(rf"({re.escape(url)})[.,;:!?)\]]+", r"\1", text)

    async def ensure_lead_demo_url(self, session: AsyncSession, lead: Lead) -> str | None:
        """Return public demo URL for the lead, generating a DemoSite on demand if missing."""
        from app.services.demos import create_demo, public_demo_url

        demo: DemoSite | None = None
        if lead.demo_id:
            demo = await session.get(DemoSite, lead.demo_id)
        if demo is None:
            res = await session.execute(
                select(DemoSite)
                .where(DemoSite.lead_id == lead.id)
                .order_by(DemoSite.created_at.desc())
                .limit(1)
            )
            demo = res.scalars().first()

        if demo is None:
            demo = await create_demo(session, lead)
            lead.demo_id = demo.id
            session.add(lead)
            await session.commit()

        identifier = getattr(demo, "slug", None) or demo.id
        return public_demo_url(identifier)

    async def notify_owner_deal(
        self, dialog: Dialog, lead_name: str, client_message: str
    ) -> None:
        """Sends immediate Telegram push notification to bot owner when deal status is reached."""
        token = settings.telegram_bot_token
        owner_id = settings.telegram_owner_id
        if not token or not owner_id:
            logger.info("Bot notification skipped: no owner_id or bot_token configured")
            return

        text = (
            "🔥 **ГОРЯЧИЙ ЛИД / СДЕЛКА В MURASAKI LEADRADAR!**\n\n"
            f"👤 **Клиент:** {dialog.peer_name or dialog.peer_username or 'Неизвестно'}\n"
            f"🏢 **Компания:** {lead_name}\n"
            f"💬 **Сообщение клиента:**\n«{client_message}»\n\n"
            "👉 Откройте Mini App -> вкладка 'Диалоги' для продолжения общения."
        )

        try:
            async with httpx.AsyncClient(timeout=10) as client:
                await client.post(
                    f"https://api.telegram.org/bot{token}/sendMessage",
                    json={
                        "chat_id": owner_id,
                        "text": text,
                        "parse_mode": "Markdown",
                    },
                )
            logger.info("Sent deal push-notification to owner %s", owner_id)
        except Exception as e:
            logger.warning("Failed to send bot deal notification: %s", e)

    async def generate_ai_reply(
        self, session: AsyncSession, dialog_id: str, demo_requested: bool = False
    ) -> dict[str, Any]:
        """Generates AI assistant reply to qualify lead, send demo when asked, and close deal."""
        dialog = await session.get(Dialog, dialog_id)
        if not dialog:
            raise ValueError("Диалог не найден")

        # Guard: Abort if auto-reply is disabled or dialog is in manual/deal mode
        if not dialog.ai_auto_reply_enabled or dialog.status in ("deal", "manual"):
            logger.info("generate_ai_reply aborted for dialog %s: disabled or manual/deal", dialog_id)
            return {"message_id": None, "text": "", "status": dialog.status, "is_deal": False}

        # Guard: Never reply to bots
        peer_u = (dialog.peer_username or "").lower()
        peer_n = (dialog.peer_name or "").lower()
        if peer_u.endswith("bot") or "bot" in peer_n or peer_u in ("spambot", "telegram"):
            logger.info("generate_ai_reply aborted for dialog %s: peer is a bot", dialog_id)
            dialog.ai_auto_reply_enabled = False
            await session.commit()
            return {"message_id": None, "text": "", "status": dialog.status, "is_deal": False}

        # Fetch lead details if available
        lead: Lead | None = None
        lead_name = "бизнес"
        lead_site_status = "нет сайта"
        if dialog.lead_id:
            lead = await session.get(Lead, dialog.lead_id)
            if lead:
                lead_name = lead.name or lead_name
                lead_site_status = "есть сайт" if lead.has_website else "нет сайта"

        # Fetch last 8 messages
        msg_stmt = (
            select(Message)
            .where(Message.dialog_id == dialog_id)
            .order_by(Message.created_at.desc())
            .limit(8)
        )
        res = await session.execute(msg_stmt)
        messages = list(reversed(res.scalars().all()))

        # Circuit breaker: count consecutive outbound AI messages
        consecutive_ai = 0
        for m in reversed(messages):
            if m.direction == "out" and m.is_ai_generated:
                consecutive_ai += 1
            else:
                break

        if consecutive_ai >= 2:
            logger.warning(
                "Circuit breaker: dialog %s already sent %d consecutive AI messages without manual reply. Switching to manual.",
                dialog_id,
                consecutive_ai,
            )
            dialog.ai_auto_reply_enabled = False
            dialog.status = "manual"
            await session.commit()
            return {
                "message_id": None,
                "text": "",
                "status": "manual",
                "is_deal": False,
            }

        history_lines = []
        for m in messages:
            prefix = "Менеджер" if m.direction == "out" else "Клиент"
            history_lines.append(f"{prefix}: {m.text}")

        history_text = "\n".join(history_lines) if history_lines else "Диалог только начат."

        ai_settings = await self.get_ai_settings(session)
        last_client_msg = next((m.text for m in reversed(messages) if m.direction == "in"), "")

        if self.check_stop_words(last_client_msg, ai_settings.get("stop_words")):
            logger.info("Stop-word detected in dialog %s — switching to manual", dialog_id)
            dialog.ai_auto_reply_enabled = False
            dialog.status = "manual"
            dialog.scheduled_demo_at = None
            await session.commit()
            return {"message_id": None, "text": "", "status": "manual", "is_deal": False}

        wants_demo = demo_requested or self.is_demo_request(last_client_msg)

        demo_url: str | None = None
        if wants_demo and lead is not None:
            try:
                demo_url = await self.ensure_lead_demo_url(session, lead)
            except Exception as demo_err:
                logger.warning("Failed to prepare demo for lead %s: %s", lead.id, demo_err)

        portfolio_url = ai_settings.get("portfolio_url") or settings.telegram_portfolio_url or ""
        portfolio_ref = f"Портфолио: {portfolio_url}. " if portfolio_url else ""
        tone = ai_settings.get("tone", "friendly")
        tone_hint = {
            "friendly": "Тон дружелюбный, тёплый и живой.",
            "expert": "Тон уверенный, экспертный и деловой.",
            "short": "Отвечай максимально сжато: 1–2 короткие фразы по делу.",
        }.get(tone, "Тон дружелюбный и деловой.")

        if demo_url:
            system_prompt = (
                "Ты — веб-разработчик / менеджер веб-студии. Клиент попросил показать демо-версию сайта. "
                f"{tone_hint} "
                "Коротко и естественно (2-3 предложения) отправь ему ссылку на готовое демо для его компании. "
                "ОБЯЗАТЕЛЬНО вынеси ссылку на ОТДЕЛЬНУЮ строку и НЕ ставь после неё точку или скобку. "
                "В конце спокойно спроси, как ему формат и что хочется доработать."
            )
            user_prompt = (
                f"Компания: '{lead_name}', статус: {lead_site_status}.\n"
                f"Ссылка на персональное демо: {demo_url}\n"
                f"История диалога:\n{history_text}\n\n"
                "Напиши ответное сообщение со ссылкой на демо:"
            )
        else:
            system_prompt = (
                "Ты — профессиональный менеджер по продажам веб-студии. "
                f"{tone_hint} "
                "Твоя задача — вежливо, уверенно и кратко квалифицировать клиента, "
                f"{portfolio_ref}"
                "и договориться о созвоне или демонстрации. "
                "Отвечай естественным языком, без канцеляризмов, максимум 2-3 коротких предложения."
            )
            user_prompt = (
                f"Контекст лида: компания '{lead_name}', статус: {lead_site_status}.\n"
                f"История диалога:\n{history_text}\n\n"
                "Напиши ответное сообщение от лица менеджера:"
            )

        try:
            ai_text = await ask_ai(user_prompt, system_prompt=system_prompt, task_type="smart", max_tokens=500, temperature=0.7)
            if not ai_text or len(ai_text.strip()) < 5:
                ai_text = ""
        except Exception as e:
            logger.info("AI reply fallback to template: %s", e)
            ai_text = ""

        if demo_url:
            if not ai_text:
                ai_text = (
                    f"Вот персональный демо-концепт сайта для «{lead_name}»:\n"
                    f"{demo_url}\n\n"
                    "Посмотрите при случае — если формат зайдёт, докрутим под ваши услуги и привяжем к домену."
                )
            elif demo_url not in ai_text:
                ai_text = f"{ai_text.strip()}\n\n{demo_url}"
            ai_text = self._clean_url_punctuation(ai_text.strip(), demo_url)
        elif not ai_text:
            ai_text = "Здравствуйте! С удовольствием поможем вам с реализацией проекта. Подскажите, когда вам удобно обсудить детали?"

        ai_text = ai_text.strip()

        # Check last client message for deal triggers
        last_client_msg = next((m.text for m in reversed(messages) if m.direction == "in"), "")
        is_deal = self.check_deal_signals(last_client_msg)
        if is_deal:
            dialog.status = "deal"
            if dialog.lead_id:
                lead = await session.get(Lead, dialog.lead_id)
                if lead:
                    lead.status = "deal"
            await self.notify_owner_deal(dialog, lead_name, last_client_msg)
        else:
            dialog.status = "ai_handling"

        # Save AI message
        new_msg = Message(
            dialog_id=dialog.id,
            account_id=dialog.account_id,
            direction="out",
            text=ai_text,
            is_ai_generated=True,
            created_at=utcnow(),
        )
        session.add(new_msg)
        dialog.last_message_at = utcnow()
        dialog.scheduled_demo_at = None
        await session.commit()
        await session.refresh(new_msg)

        # Attempt sending to Telegram with human-like typing indicator
        try:
            acc = await session.get(TgAccount, dialog.account_id)
            if acc:
                client = await account_pool.get_client_for_account(acc)
                await client.connect()
                if await client.is_user_authorized():
                    peer_val = dialog.peer_username or int(dialog.peer_id) if dialog.peer_id.isdigit() else dialog.peer_id
                    entity = await client.get_entity(peer_val)
                    if ai_settings.get("typing_enabled", True) and hasattr(client, "action"):
                        try:
                            async with client.action(entity, "typing"):
                                await asyncio.sleep(random.uniform(2.5, 4.8))
                        except Exception:
                            pass
                    sent = await client.send_message(entity, ai_text, parse_mode="md", link_preview=False)
                    new_msg.tg_message_id = getattr(sent, "id", None)
                    await session.commit()
        except Exception as send_err:
            logger.warning("Telegram direct send failed for dialog %s: %s", dialog.id, send_err)

        return {
            "message_id": new_msg.id,
            "text": ai_text,
            "status": dialog.status,
            "is_deal": is_deal,
        }

    async def handle_incoming_auto_reply(self, dialog_id: str, client_text: str) -> None:
        """Processes incoming client message and triggers AI reply (with random delay for demo requests)."""
        demo_requested = self.is_demo_request(client_text)

        async with SessionLocal() as session:
            dialog = await session.get(Dialog, dialog_id)
            if not dialog:
                return
            if not dialog.ai_auto_reply_enabled:
                logger.info("Auto-reply skipped for dialog %s: disabled", dialog_id)
                return
            if dialog.status in ("deal", "manual"):
                logger.info("Auto-reply skipped for dialog %s: status is %s", dialog_id, dialog.status)
                return
            if not dialog.lead_id:
                logger.info("Auto-reply skipped for dialog %s: not a registered outreach lead", dialog_id)
                dialog.ai_auto_reply_enabled = False
                await session.commit()
                return

            peer_u = (dialog.peer_username or "").lower()
            peer_n = (dialog.peer_name or "").lower()
            if peer_u.endswith("bot") or "bot" in peer_n or peer_u in ("spambot", "telegram"):
                logger.info("Auto-reply skipped for dialog %s: peer is a bot", dialog_id)
                dialog.ai_auto_reply_enabled = False
                await session.commit()
                return

            if not demo_requested:
                # Normal reply: short human pause (2.5s)
                await asyncio.sleep(2.5)
                try:
                    await self.generate_ai_reply(session, dialog_id, demo_requested=False)
                    logger.info("Sent automated AI reply to dialog %s", dialog_id)
                except Exception as e:
                    logger.error("Failed auto AI reply for dialog %s: %s", dialog_id, e)
                return

        # Demo requested: prevent duplicate scheduled sends for the same dialog
        if dialog_id in self._pending_demo_dialogs:
            logger.info("Delayed demo reply already pending for dialog %s", dialog_id)
            return

        self._pending_demo_dialogs.add(dialog_id)
        try:
            async with SessionLocal() as sched_session:
                ai_settings = await self.get_ai_settings(sched_session)
                delay = self.get_demo_delay_seconds(ai_settings)
                d_row = await sched_session.get(Dialog, dialog_id)
                if d_row:
                    d_row.scheduled_demo_at = utcnow() + timedelta(seconds=delay)
                    await sched_session.commit()

            logger.info(
                "Lead requested demo in dialog %s — scheduling reply in %.1f seconds",
                dialog_id,
                delay,
            )
            await asyncio.sleep(delay)

            async with SessionLocal() as fresh_session:
                fresh_dialog = await fresh_session.get(Dialog, dialog_id)
                if (
                    not fresh_dialog
                    or not fresh_dialog.ai_auto_reply_enabled
                    or fresh_dialog.status in ("deal", "manual")
                    or fresh_dialog.scheduled_demo_at is None
                ):
                    logger.info(
                        "Delayed demo reply cancelled for dialog %s: state changed or already sent",
                        dialog_id,
                    )
                    return

                await self.generate_ai_reply(fresh_session, dialog_id, demo_requested=True)
                logger.info("Sent delayed demo reply to dialog %s after %.1fs", dialog_id, delay)
        except Exception as e:
            logger.error("Failed delayed demo reply for dialog %s: %s", dialog_id, e)
        finally:
            self._pending_demo_dialogs.discard(dialog_id)

    async def process_due_scheduled_demos(self) -> int:
        """Pick up any persisted Dialog/OutreachLead demo replies due after restart."""
        processed = 0
        now = utcnow()
        async with SessionLocal() as session:
            due_dialogs = (
                await session.execute(
                    select(Dialog).where(
                        Dialog.scheduled_demo_at.is_not(None),
                        Dialog.scheduled_demo_at <= now,
                        Dialog.ai_auto_reply_enabled.is_(True),
                        Dialog.status == "ai_handling",
                    )
                )
            ).scalars().all()

            for dlg in due_dialogs:
                if dlg.id in self._pending_demo_dialogs:
                    continue
                try:
                    await self.generate_ai_reply(session, dlg.id, demo_requested=True)
                    processed += 1
                except Exception as exc:
                    logger.warning("Scheduled demo recovery failed for dialog %s: %s", dlg.id, exc)
                    dlg.scheduled_demo_at = None
                    await session.commit()
        return processed

    def start_scheduled_demo_loop(self) -> None:
        if self._scheduler_task and not self._scheduler_task.done():
            return

        async def _loop() -> None:
            while True:
                try:
                    await asyncio.sleep(15.0)
                    await self.process_due_scheduled_demos()
                    from app.services.outreach_worker import outreach_worker
                    await outreach_worker.process_due_outreach_demos()
                except asyncio.CancelledError:
                    break
                except Exception as exc:
                    logger.debug("Scheduled demo loop notice: %s", exc)

        self._scheduler_task = asyncio.create_task(_loop())

    def stop_scheduled_demo_loop(self) -> None:
        if self._scheduler_task and not self._scheduler_task.done():
            self._scheduler_task.cancel()
            self._scheduler_task = None


inbox_service = InboxService()
