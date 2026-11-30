from __future__ import annotations

import asyncio
import html
import logging
import random
from datetime import datetime, timezone
from typing import Any

import httpx
from sqlalchemy import select

from app.config import settings
from app.db import SessionLocal
from app.models import Lead, TelegramOrder, utcnow
from app.services.lead_notifier import WEB_APP_URL, lead_notifier

logger = logging.getLogger(__name__)

WELCOME_TEXT = (
    "👋 <b>Добро пожаловать в Murasaki LeadRadar!</b>\n\n"
    "🚀 <b>Ваш личный радар заказов и AI-ассистент:</b>\n"
    "• Мониторинг заказов с бирж <b>Kwork</b> и <b>FL.ru</b> в реальном времени\n"
    "• Радар Telegram-каналов и чатов фриланса\n"
    "• Мгновенные уведомления о новых заказах прямо в этот чат\n"
    "• Генерация офферов в 1 клик и <b>автоотклик с вашего Telegram-аккаунта</b>\n"
    "• Автопостинг промо с портфолио по расписанию\n\n"
    "🔔 <i>Этот чат подключен к уведомлениям о новых заказах!</i>\n"
    "👇 Откройте Mini App или нажмите /test_lead для проверки:"
)


class TelegramBotRunner:
    def __init__(self) -> None:
        self._running = False
        self._task: asyncio.Task | None = None
        self._awaiting_kwork_chats: set[int] = set()

    def start(self) -> None:
        if not settings.telegram_bot_token:
            logger.info("Bot runner: no TELEGRAM_BOT_TOKEN set.")
            return
        if self._task is None or self._task.done():
            self._running = True
            self._task = asyncio.create_task(self._poll_loop())

    def stop(self) -> None:
        self._running = False
        if self._task and not self._task.done():
            self._task.cancel()

    async def _handle_callback_query(
        self, client: httpx.AsyncClient, base_url: str, callback_query: dict[str, Any]
    ) -> None:
        cb_id = callback_query.get("id")
        cb_data = callback_query.get("data") or ""
        msg = callback_query.get("message") or {}
        chat_id = msg.get("chat", {}).get("id")
        message_id = msg.get("message_id")

        if not chat_id or not message_id:
            try:
                await client.post(f"{base_url}/answerCallbackQuery", json={"callback_query_id": cb_id})
            except Exception:
                pass
            return

        if cb_data.startswith(("dlg_send_demo:", "dlg_ai_on:", "dlg_manual:", "ol_send_demo:")):
            await self._handle_dialog_action_callback(client, base_url, cb_id, chat_id, cb_data)
            return

        # 0b. Action: Toggle Autonomous Outreach Worker (outreach_toggle:on|off) or clear pause (outreach_resume)
        if cb_data == "outreach_resume":
            from app.services.outreach_worker import outreach_worker
            st = await outreach_worker.clear_pause()
            try:
                await client.post(
                    f"{base_url}/answerCallbackQuery",
                    json={"callback_query_id": cb_id, "text": "▶️ Пауза снята, рассылка возобновлена!"},
                )
            except Exception:
                pass
            text, markup = self._format_outreach_status(st)
            await client.post(
                f"{base_url}/editMessageText",
                json={
                    "chat_id": chat_id,
                    "message_id": message_id,
                    "text": text,
                    "parse_mode": "HTML",
                    "reply_markup": markup,
                },
            )
            return

        if cb_data.startswith("outreach_toggle:"):
            target_state = cb_data.split(":", 1)[1] == "on"
            from app.services.outreach_worker import outreach_worker
            st = await outreach_worker.set_autonomous_enabled(target_state)
            try:
                await client.post(
                    f"{base_url}/answerCallbackQuery",
                    json={
                        "callback_query_id": cb_id,
                        "text": "▶️ Авто-рассылка включена" if target_state else "⏸ Авто-рассылка выключена",
                    },
                )
            except Exception:
                pass
            text, markup = self._format_outreach_status(st)
            await client.post(
                f"{base_url}/editMessageText",
                json={
                    "chat_id": chat_id,
                    "message_id": message_id,
                    "text": text,
                    "parse_mode": "HTML",
                    "reply_markup": markup,
                },
            )
            return

        # 0. Action: Trigger Kwork constructor prompt from button
        if cb_data == "cmd:kwork":
            self._awaiting_kwork_chats.add(chat_id)
            try:
                await client.post(
                    f"{base_url}/answerCallbackQuery",
                    json={"callback_query_id": cb_id, "text": "Вставь текст заявки с Kwork следующим сообщением"},
                )
            except Exception:
                pass
            await client.post(
                f"{base_url}/sendMessage",
                json={
                    "chat_id": chat_id,
                    "text": (
                        "🎯 <b>Конструктор отклика Kwork</b>\n\n"
                        "Просто вставь и отправь сюда текст заявки с Kwork — я сразу соберу готовый отклик, "
                        "который можно скопировать в 1 тап."
                    ),
                    "parse_mode": "HTML",
                },
            )
            return

        # 0c. Action: Regenerate Kwork draft in another style (kwork_regen:<order_id>:<style>)
        if cb_data.startswith("kwork_regen:"):
            parts = cb_data.split(":", 2)
            if len(parts) == 3:
                order_id, new_style = parts[1], parts[2]
                try:
                    await client.post(
                        f"{base_url}/answerCallbackQuery",
                        json={"callback_query_id": cb_id, "text": "✨ Пересобираю отклик..."},
                    )
                except Exception:
                    pass
                async with SessionLocal() as session:
                    order = await session.get(TelegramOrder, order_id)
                    if order:
                        await self._send_kwork_draft_reply(
                            client,
                            base_url,
                            chat_id,
                            order.raw_text,
                            style=new_style,
                            existing_order=order,
                            edit_message_id=message_id,
                        )
            return

        # 0d. Action: Build full deliverable project / demo from Kwork brief (kwork_build:<order_id>)
        if cb_data.startswith("kwork_build:"):
            order_id = cb_data.split(":", 1)[1]
            try:
                await client.post(
                    f"{base_url}/answerCallbackQuery",
                    json={"callback_query_id": cb_id, "text": "🏗 Собираю проект (сайт / бот / код)..."},
                )
            except Exception:
                pass
            async with SessionLocal() as session:
                order = await session.get(TelegramOrder, order_id)
                if order:
                    from app.services.freelance_builder import build_freelance_project, build_project_zip

                    res = await build_freelance_project(
                        session=session,
                        order_text=order.raw_text,
                        project_type="auto",
                        proposal_style="balanced",
                        save_to_history=False,
                    )
                    dtype = res["detected_type"]
                    title = res["project_title"]
                    stack = res["stack_summary"]
                    proposal = res["proposal"]
                    preview_url = res.get("preview_url")
                    files = res.get("files") or []

                    preview_line = (
                        f"🌐 <b>Живой прототип:</b> {html.escape(preview_url)}\n"
                        if preview_url
                        else ""
                    )
                    file_list = ", ".join(f"<code>{html.escape(f['path'])}</code>" for f in files[:6])
                    await client.post(
                        f"{base_url}/sendMessage",
                        json={
                            "chat_id": chat_id,
                            "text": (
                                f"✅ <b>Проект собран ({html.escape(dtype)})</b>\n"
                                f"📌 <b>{html.escape(title)}</b>\n"
                                f"🧩 <i>{html.escape(stack)}</i>\n"
                                f"{preview_line}"
                                f"📁 <b>Файлы:</b> {file_list}\n\n"
                                "<b>Готовый отклик:</b>\n"
                                f"<pre>{html.escape(proposal)}</pre>"
                            ),
                            "parse_mode": "HTML",
                            "disable_web_page_preview": True,
                        },
                    )
                    if files:
                        raw_zip, filename = build_project_zip(title, files)
                        await client.post(
                            f"{base_url}/sendDocument",
                            data={"chat_id": str(chat_id), "caption": f"📦 Исходники: {title}"},
                            files={"document": (filename, raw_zip, "application/zip")},
                        )
            return

        # 0. Action: Trigger test lead from button
        if cb_data == "cmd:test_lead":
            try:
                await client.post(
                    f"{base_url}/answerCallbackQuery",
                    json={"callback_query_id": cb_id, "text": "⚡️ Создаю тестовую карточку заказа..."},
                )
            except Exception:
                pass
            await self._handle_test_lead_command(client, base_url, chat_id)
            return

        # 1. Action: Generate AI Offer (gen_offer:<order_id>)
        if cb_data.startswith("gen_offer:"):
            order_id = cb_data.split(":", 1)[1]
            try:
                await client.post(
                    f"{base_url}/answerCallbackQuery",
                    json={"callback_query_id": cb_id, "text": "✨ Нейросеть генерирует персональный оффер..."},
                )
            except Exception:
                pass

            async with SessionLocal() as session:
                order = await session.get(TelegramOrder, order_id)
                if not order:
                    return

                from app.services.telegram_service import generate_ai_response

                new_response = await generate_ai_response(
                    order.raw_text, category=order.category
                )
                order.response_text = new_response
                await session.commit()
                await session.refresh(order)

                text, markup = lead_notifier.format_order_card(order)
                await client.post(
                    f"{base_url}/editMessageText",
                    json={
                        "chat_id": chat_id,
                        "message_id": message_id,
                        "text": text,
                        "parse_mode": "HTML",
                        "reply_markup": markup,
                        "disable_web_page_preview": True,
                    },
                )
            return

        # 2. Action: Auto-reply from User's Account (auto_reply:<order_id>)
        if cb_data.startswith("auto_reply:"):
            order_id = cb_data.split(":", 1)[1]
            try:
                await client.post(
                    f"{base_url}/answerCallbackQuery",
                    json={"callback_query_id": cb_id, "text": "🚀 Отправляю отклик с вашего аккаунта..."},
                )
            except Exception:
                pass

            async with SessionLocal() as session:
                order = await session.get(TelegramOrder, order_id)
                if not order:
                    return

                if order.status == "sent":
                    try:
                        await client.post(
                            f"{base_url}/answerCallbackQuery",
                            json={"callback_query_id": cb_id, "text": "Отклик уже был отправлен ранее!"},
                        )
                    except Exception:
                        pass
                    return

                from app.services.telegram_service import generate_ai_response, telegram_manager

                pitch_text = order.response_text
                if not pitch_text:
                    pitch_text = await generate_ai_response(order.raw_text, category=order.category)
                    order.response_text = pitch_text
                    await session.commit()

                recipient = order.author_username or order.chat_id
                logger.info("Bot runner: Auto-reply triggered for order %s to %s", order.id, recipient)
                result = await telegram_manager.send_direct_message(recipient, pitch_text)

                if result.success:
                    order.status = "sent"
                    order.responded_at = utcnow()
                    await session.commit()

                    now_msk = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")
                    clean_recip = (order.author_username or order.chat_id or "").lstrip("@")
                    success_html = (
                        "✅ <b>АВТООТКЛИК УСПЕШНО ОТПРАВЛЕН С ВАШЕГО АККАУНТА!</b>\n\n"
                        f"📤 <b>Получатель:</b> <code>@{clean_recip}</code>\n"
                        f"⏱ <b>Время:</b> {now_msk}\n"
                        f"📌 <b>Заказ:</b> {html.escape(order.summary or order.raw_text[:120])}\n\n"
                        "💬 <b>Отправленный текст:</b>\n"
                        f"<blockquote>{html.escape(pitch_text)}</blockquote>"
                    )

                    keyboard: list[list[dict[str, Any]]] = []
                    if clean_recip:
                        keyboard.append([
                            {
                                "text": "💬 Открыть диалог в ЛС",
                                "url": f"https://t.me/{clean_recip}",
                            }
                        ])
                    keyboard.append([
                        {
                            "text": "📱 Открыть в Mini App",
                            "web_app": {"url": WEB_APP_URL},
                        }
                    ])

                    await client.post(
                        f"{base_url}/editMessageText",
                        json={
                            "chat_id": chat_id,
                            "message_id": message_id,
                            "text": success_html,
                            "parse_mode": "HTML",
                            "reply_markup": {"inline_keyboard": keyboard},
                            "disable_web_page_preview": True,
                        },
                    )
                else:
                    err_msg = html.escape(result.error or "Неизвестная ошибка")
                    clean_recip = (order.author_username or order.chat_id or "").lstrip("@")
                    fail_html = (
                        "⚠️ <b>НЕ УДАЛОСЬ ОТПРАВИТЬ АВТООТКЛИК С АККАУНТА</b>\n\n"
                        f"<b>Причина:</b> <i>{err_msg}</i>\n\n"
                        "💡 <b>Решение:</b>\n"
                        "• Убедитесь, что Telegram-аккаунт подключен во вкладке <b>«Прогрев»</b>\n"
                        "• Или перейдите напрямую в ЛС к клиенту по кнопке ниже и отправьте скопированный текст:\n\n"
                        f"<blockquote>{html.escape(pitch_text)}</blockquote>"
                    )

                    keyboard = [
                        [
                            {
                                "text": "💬 Перейти в ЛС и отправить вручную",
                                "url": f"https://t.me/{clean_recip}" if clean_recip else (order.source_url or "https://t.me"),
                            }
                        ],
                        [
                            {
                                "text": "📱 Открыть Mini App",
                                "web_app": {"url": WEB_APP_URL},
                            }
                        ],
                    ]

                    await client.post(
                        f"{base_url}/editMessageText",
                        json={
                            "chat_id": chat_id,
                            "message_id": message_id,
                            "text": fail_html,
                            "parse_mode": "HTML",
                            "reply_markup": {"inline_keyboard": keyboard},
                            "disable_web_page_preview": True,
                        },
                    )
            return

        # 3. Action: Skip Order (skip_order:<order_id>)
        if cb_data.startswith("skip_order:"):
            order_id = cb_data.split(":", 1)[1]
            try:
                await client.post(
                    f"{base_url}/answerCallbackQuery",
                    json={"callback_query_id": cb_id, "text": "Заказ пропущен"},
                )
            except Exception:
                pass

            async with SessionLocal() as session:
                order = await session.get(TelegramOrder, order_id)
                if order:
                    order.status = "skipped"
                    await session.commit()
                    text, markup = lead_notifier.format_order_card(order)
                    await client.post(
                        f"{base_url}/editMessageText",
                        json={
                            "chat_id": chat_id,
                            "message_id": message_id,
                            "text": text,
                            "parse_mode": "HTML",
                            "reply_markup": markup,
                            "disable_web_page_preview": True,
                        },
                    )
            return

        # Fallback default callback answer
        try:
            await client.post(f"{base_url}/answerCallbackQuery", json={"callback_query_id": cb_id})
        except Exception:
            pass

    async def _send_kwork_draft_reply(
        self,
        client: httpx.AsyncClient,
        base_url: str,
        chat_id: int,
        order_text: str,
        style: str = "balanced",
        existing_order: TelegramOrder | None = None,
        edit_message_id: int | None = None,
    ) -> None:
        from app.services.telegram_service import build_kwork_proposal, extract_order_summary

        norm_style = style if style in ("balanced", "short", "demo_first", "expert") else "balanced"
        proposal = await build_kwork_proposal(order_text=order_text, style=norm_style)

        async with SessionLocal() as session:
            if existing_order is not None:
                order = await session.get(TelegramOrder, existing_order.id)
                if order:
                    order.response_text = proposal
                    session.add(order)
                    await session.commit()
                    order_id = order.id
                else:
                    order_id = existing_order.id
            else:
                order = TelegramOrder(
                    chat_id="kwork.ru",
                    chat_title="Kwork — Конструктор",
                    source="kwork",
                    message_id=random.randint(100000, 999999),
                    author_name="Ручная заявка Kwork",
                    raw_text=order_text.strip(),
                    summary=extract_order_summary(order_text),
                    category="Kwork отклик",
                    response_text=proposal,
                    status="draft",
                )
                session.add(order)
                await session.commit()
                await session.refresh(order)
                order_id = order.id

        style_labels = {
            "balanced": "Деловой",
            "short": "Короткий",
            "demo_first": "С мини-демо",
            "expert": "Экспертный",
        }
        msg_text = (
            f"🎯 <b>Готовый отклик для Kwork</b> ({style_labels[norm_style]}, {len(proposal)} симв.):\n\n"
            f"<pre>{html.escape(proposal)}</pre>\n"
            "<i>Нажми на текст выше, чтобы скопировать в 1 тап.</i>"
        )
        markup = {
            "inline_keyboard": [
                [
                    {"text": "✂️ Короче", "callback_data": f"kwork_regen:{order_id}:short"},
                    {"text": "🎨 С мини-демо", "callback_data": f"kwork_regen:{order_id}:demo_first"},
                ],
                [
                    {"text": "🛠 Экспертно", "callback_data": f"kwork_regen:{order_id}:expert"},
                    {"text": "✨ Деловой", "callback_data": f"kwork_regen:{order_id}:balanced"},
                ],
                [
                    {"text": "🏗 Собрать сайт / бота / архив", "callback_data": f"kwork_build:{order_id}"},
                ],
                [
                    {"text": "🔄 Новая заявка", "callback_data": "cmd:kwork"},
                ],
            ]
        }

        if edit_message_id:
            await client.post(
                f"{base_url}/editMessageText",
                json={
                    "chat_id": chat_id,
                    "message_id": edit_message_id,
                    "text": msg_text,
                    "parse_mode": "HTML",
                    "reply_markup": markup,
                    "disable_web_page_preview": True,
                },
            )
        else:
            await client.post(
                f"{base_url}/sendMessage",
                json={
                    "chat_id": chat_id,
                    "text": msg_text,
                    "parse_mode": "HTML",
                    "reply_markup": markup,
                    "disable_web_page_preview": True,
                },
            )

    async def _handle_test_lead_command(
        self, client: httpx.AsyncClient, base_url: str, chat_id: int
    ) -> None:
        """Create a realistic demo order and send interactive notification."""
        from datetime import timedelta
        from app.models import TelegramOrder
        from app.services.telegram_service import generate_ai_response

        sample_orders = [
            (
                "Нужен лендинг под ключ для студии автодетейлинга и оклейки авто пленкой. "
                "Дизайн, адаптивная верстка, калькулятор стоимости услуг, форма заявки в TG. "
                "Бюджет 45 000 руб. Писать в ЛС @detailing_pro_msk",
                "Лендинг для студии детейлинга",
                "45 000 ₽",
                "detailing_pro_msk",
                "Алексей Детейлинг",
                "@freelancetavern",
                "Freelance Tavern (Заказы)",
            ),
            (
                "Требуется разработка Telegram Mini App магазина доставки суши и роллов. "
                "Корзина, выбор адреса, онлайн-оплата и уведомления курьеру. Бюджет 80 000 руб. Отклики в лс @tokyo_sushi_owner",
                "Telegram Mini App доставки суши",
                "80 000 ₽",
                "tokyo_sushi_owner",
                "Tokyo Sushi Owner",
                "@it_freelance_chat",
                "IT Freelance Чат & Биржа",
            ),
        ]

        text, summary, budget, username, name, channel_id, channel_title = random.choice(sample_orders)
        ai_resp = await generate_ai_response(text)

        async with SessionLocal() as session:
            order = TelegramOrder(
                chat_id=channel_id,
                chat_title=channel_title,
                message_id=random.randint(10000, 99999),
                author_username=username,
                author_name=name,
                raw_text=text,
                summary=summary,
                category="Веб-сайт",
                budget=budget,
                response_text=ai_resp,
                scheduled_for=utcnow() + timedelta(minutes=10),
                status="pending",
            )
            session.add(order)
            await session.commit()
            await session.refresh(order)

            card_text, markup = lead_notifier.format_order_card(order)
            await client.post(
                f"{base_url}/sendMessage",
                json={
                    "chat_id": chat_id,
                    "text": card_text,
                    "parse_mode": "HTML",
                    "reply_markup": markup,
                    "disable_web_page_preview": True,
                },
            )

    async def _handle_dialog_action_callback(
        self,
        client: httpx.AsyncClient,
        base_url: str,
        cb_id: str,
        chat_id: int,
        cb_data: str,
    ) -> None:
        """Handle quick action inline buttons on reply-forward / demo-view alerts."""
        from app.db import SessionLocal
        from app.models import Dialog, OutreachLead
        from app.services.inbox_service import inbox_service

        action, target_id = cb_data.split(":", 1)
        answer_text = "Готово"
        follow_msg = ""

        try:
            async with SessionLocal() as db:
                if action in ("dlg_send_demo", "dlg_ai_on", "dlg_manual"):
                    dlg = await db.get(Dialog, target_id)
                    if not dlg:
                        answer_text = "Диалог не найден"
                    elif action == "dlg_ai_on":
                        dlg.ai_auto_reply_enabled = True
                        dlg.status = "ai_handling"
                        await db.commit()
                        answer_text = "🤖 ИИ-автоответчик включён"
                        follow_msg = f"🤖 ИИ-дожим включён для <b>{html.escape(dlg.peer_name or dlg.peer_username or dlg.peer_id)}</b>"
                    elif action == "dlg_manual":
                        dlg.ai_auto_reply_enabled = False
                        dlg.status = "manual"
                        dlg.scheduled_demo_at = None
                        await db.commit()
                        answer_text = "✋ Переведено в ручной режим"
                        follow_msg = f"✋ Диалог с <b>{html.escape(dlg.peer_name or dlg.peer_username or dlg.peer_id)}</b> переведён в ручной режим"
                    elif action == "dlg_send_demo":
                        prev_enabled = dlg.ai_auto_reply_enabled
                        prev_status = dlg.status
                        dlg.ai_auto_reply_enabled = True
                        if dlg.status == "manual":
                            dlg.status = "ai_handling"
                        await db.commit()
                        res = await inbox_service.generate_ai_reply(db, dlg.id, demo_requested=True)
                        dlg.ai_auto_reply_enabled = prev_enabled
                        if prev_status == "manual":
                            dlg.status = "manual"
                        await db.commit()
                        answer_text = "📤 Демо отправлено!" if res.get("text") else "⚠️ Не удалось отправить демо"
                        if res.get("text"):
                            follow_msg = f"📤 Демо отправлено клиенту <b>{html.escape(dlg.peer_name or dlg.peer_username or dlg.peer_id)}</b>"
                elif action == "ol_send_demo":
                    ol = await db.get(OutreachLead, target_id)
                    if not ol:
                        answer_text = "Лид не найден"
                    else:
                        from app.services.outreach_worker import outreach_worker
                        ok = await outreach_worker._dispatch_outreach_demo_row(db, ol)
                        answer_text = "📤 Демо отправлено!" if ok else "⚠️ Не удалось отправить демо"
        except Exception as exc:
            logger.warning("Dialog action callback error (%s): %s", cb_data, exc)
            answer_text = f"Ошибка: {str(exc)[:60]}"

        try:
            await client.post(
                f"{base_url}/answerCallbackQuery",
                json={"callback_query_id": cb_id, "text": answer_text},
            )
        except Exception:
            pass

        if follow_msg:
            try:
                await client.post(
                    f"{base_url}/sendMessage",
                    json={"chat_id": chat_id, "text": follow_msg, "parse_mode": "HTML"},
                )
            except Exception:
                pass

    def _format_outreach_status(self, st: dict[str, Any]) -> tuple[str, dict[str, Any]]:
        enabled = bool(st.get("enabled"))
        status_line = "🟢 <b>Включён</b>" if enabled else "🔴 <b>Выключен</b>"
        sess_label = st.get("session_label")
        if st.get("session_configured"):
            sess_line = f"✅ Подключена (<code>{html.escape(str(sess_label))}</code>)" if sess_label else "✅ Подключена"
        else:
            sess_line = "⚠️ Не задана (добавьте аккаунт во вкладке «Аккаунты» или OUTREACH_SESSION_STRING)"
        window_line = "✅ В рабочем окне" if st.get("in_work_window") else "🌙 Вне окна"
        paused_line = f"\n⏸ <b>Пауза до:</b> {html.escape(str(st['paused_until']))}" if st.get("paused_until") else ""
        err_line = f"\n⚠️ <b>Последняя ошибка:</b> <code>{html.escape(str(st['last_error'])[:180])}</code>" if st.get("last_error") else ""

        acc_status = st.get("account_status")
        available_accounts = int(st.get("available_accounts") or 0)
        if acc_status == "spamblock":
            acc_line = (
                "\n🚫 <b>@SpamBot подтвердил ограничение аккаунта</b>: он не может писать незнакомым. "
                "Добавьте другой аккаунт или дождитесь снятия лимита."
            )
        elif st.get("account_flood_until"):
            acc_line = (
                "\n⏳ <b>Временный лимит Telegram на новые чаты</b> — аккаунт вернётся в работу после "
                f"<code>{html.escape(str(st['account_flood_until']))}</code>. Это не блокировка."
            )
        elif acc_status in ("floodwait", "banned"):
            acc_line = f"\n⏳ <b>Аккаунт:</b> {html.escape(str(acc_status))}"
        elif st.get("session_configured") and available_accounts == 0:
            acc_line = "\n⚠️ <b>Нет доступных аккаунтов</b> для рассылки."
        else:
            acc_line = ""
        pause_html = f"{paused_line}{acc_line}{err_line}"

        text = (
            "🤖 <b>Автономный аутрич-воркер</b>\n\n"
            f"• Статус: {status_line}\n"
            f"• Сессия юзербота: {sess_line}\n"
            f"• Рабочее окно: {html.escape(str(st.get('work_hours', '11:00–18:00 МСК')))} ({window_line})\n"
            f"• Отправлено сегодня: <b>{st.get('sent_today', 0)} / {st.get('daily_limit', 12)}</b>\n"
            f"• В очереди (<code>queued</code>): <b>{st.get('queued_count', 0)}</b>\n"
            f"• Всего отправлено: <b>{st.get('total_sent', 0)}</b> · Пропущено (нет TG / фото): "
            f"<b>{st.get('skipped_no_tg', 0)} / {st.get('skipped_bad_quality', 0)}</b>"
            f"{pause_html}"
        )
        btn = (
            {"text": "⏸ Выключить рассылку", "callback_data": "outreach_toggle:off"}
            if enabled
            else {"text": "▶️ Включить рассылку", "callback_data": "outreach_toggle:on"}
        )
        rows = [[btn]]
        if st.get("paused_until") or acc_status == "spamblock" or available_accounts == 0:
            rows.append([{"text": "🔄 Снять паузу и продолжить", "callback_data": "outreach_resume"}])
        return text, {"inline_keyboard": rows}

    async def _poll_loop(self) -> None:
        token = settings.telegram_bot_token
        base_url = f"https://api.telegram.org/bot{token}"
        offset = 0
        logger.info(
            "Starting Telegram Bot long-polling loop for @%s",
            getattr(settings, "telegram_bot_username", "bot"),
        )

        async with httpx.AsyncClient(timeout=35) as client:
            while self._running:
                try:
                    resp = await client.get(
                        f"{base_url}/getUpdates",
                        params={"offset": offset, "timeout": 20},
                    )
                    if resp.status_code != 200:
                        await asyncio.sleep(3)
                        continue

                    data = resp.json()
                    updates = data.get("result", [])
                    for update in updates:
                        update_id = update.get("update_id", 0)
                        offset = max(offset, update_id + 1)

                        # Handle Callback Queries (Button clicks)
                        callback_query = update.get("callback_query")
                        if callback_query:
                            await self._handle_callback_query(client, base_url, callback_query)
                            continue

                        # Handle Incoming Messages
                        msg = update.get("message")
                        if not msg:
                            continue

                        chat_id = msg.get("chat", {}).get("id")
                        if not chat_id:
                            continue

                        # Automatically register this chat as a lead alert subscriber
                        await lead_notifier.add_subscriber(chat_id)
                        settings.telegram_owner_id = chat_id

                        text = (msg.get("text") or "").strip()

                        if text.startswith("/test_lead") or text.startswith("/demo_lead"):
                            await self._handle_test_lead_command(client, base_url, chat_id)

                        elif text.startswith("/outreach_status"):
                            from app.services.outreach_worker import outreach_worker
                            st = await outreach_worker.get_autonomous_status()
                            status_text, status_markup = self._format_outreach_status(st)
                            await client.post(
                                f"{base_url}/sendMessage",
                                json={
                                    "chat_id": chat_id,
                                    "text": status_text,
                                    "parse_mode": "HTML",
                                    "reply_markup": status_markup,
                                },
                            )

                        elif text.startswith("/kwork"):
                            raw_order = text[len("/kwork"):].strip()
                            if len(raw_order) >= 10:
                                self._awaiting_kwork_chats.discard(chat_id)
                                await self._send_kwork_draft_reply(client, base_url, chat_id, raw_order)
                            else:
                                self._awaiting_kwork_chats.add(chat_id)
                                await client.post(
                                    f"{base_url}/sendMessage",
                                    json={
                                        "chat_id": chat_id,
                                        "text": (
                                            "🎯 <b>Конструктор отклика Kwork</b>\n\n"
                                            "Вставь и отправь текст заявки следующим сообщением (или сразу "
                                            "<code>/kwork текст заявки...</code>)."
                                        ),
                                        "parse_mode": "HTML",
                                    },
                                )

                        elif text.startswith("/settings") or text.startswith("/radar") or text.startswith("/autopost"):
                            await client.post(
                                f"{base_url}/sendMessage",
                                json={
                                    "chat_id": chat_id,
                                    "text": (
                                        "⚙️ <b>Настройки модулей LeadRadar:</b>\n\n"
                                        "• <b>ТГ Радар заказов:</b> автоотклик, рабочие часы (МСК), ключевые и стоп-слова\n"
                                        "• <b>Автопосев визиток:</b> автопостинг промо, интервалы ротации, портфолио и фото-скриншоты\n"
                                        "• <b>Уведомления:</b> данный чат подписан на моментальные алерты о заказах\n\n"
                                        "👇 Откройте панель настроек в приложении:"
                                    ),
                                    "parse_mode": "HTML",
                                    "reply_markup": {
                                        "inline_keyboard": [
                                            [
                                                {
                                                    "text": "⚙️ Открыть настройки в Mini App",
                                                    "web_app": {"url": WEB_APP_URL},
                                                }
                                            ],
                                            [
                                                {
                                                    "text": "🧪 Протестировать карточку лида",
                                                    "callback_data": "cmd:test_lead",
                                                }
                                            ],
                                        ]
                                    },
                                },
                            )
                        elif text.startswith("/start"):
                            await client.post(
                                f"{base_url}/sendMessage",
                                json={
                                    "chat_id": chat_id,
                                    "text": WELCOME_TEXT,
                                    "parse_mode": "HTML",
                                    "reply_markup": {
                                        "inline_keyboard": [
                                            [
                                                {
                                                    "text": "🚀 Открыть LeadRadar Mini App",
                                                    "web_app": {"url": WEB_APP_URL},
                                                }
                                            ],
                                            [
                                                {
                                                    "text": "🎯 Конструктор отклика Kwork",
                                                    "callback_data": "cmd:kwork",
                                                }
                                            ],
                                            [
                                                {
                                                    "text": "🧪 Тестовый заказ с кнопками",
                                                    "callback_data": "cmd:test_lead",
                                                }
                                            ],
                                            [
                                                {
                                                    "text": "💼 Портфолио Murasaki",
                                                    "url": "https://murasaki-portfolio.vercel.app/",
                                                }
                                            ],
                                        ]
                                    },
                                },
                            )
                        elif text and not text.startswith("/") and chat_id in self._awaiting_kwork_chats:
                            if len(text) < 10:
                                await client.post(
                                    f"{base_url}/sendMessage",
                                    json={
                                        "chat_id": chat_id,
                                        "text": "Пришли текст заявки чуть подробнее (от 10 символов).",
                                    },
                                )
                            else:
                                self._awaiting_kwork_chats.discard(chat_id)
                                await self._send_kwork_draft_reply(client, base_url, chat_id, text)
                except asyncio.CancelledError:
                    break
                except Exception as exc:
                    logger.debug("Bot poll error (retrying): %s", exc)
                    await asyncio.sleep(2)


bot_runner = TelegramBotRunner()
