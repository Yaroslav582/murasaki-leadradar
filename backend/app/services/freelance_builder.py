"""Universal Freelance & Kwork Project Constructor.

Turns any raw Kwork / FL.ru / Telegram order text into:
- For sites & Telegram Mini Apps: a live hosted HTML prototype (DemoSite + public URL + AI refine) + ZIP source files.
- For Telegram bots, parsers & scripts: a complete runnable multi-file project (aiogram 3 / httpx / README / requirements) + ZIP export.
- A tailored Kwork bid/proposal aligned with the generated deliverable.
"""

from __future__ import annotations

import html as html_lib
import io
import logging
import re
import zipfile
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DemoSite, Lead, TelegramOrder, new_id
from app.services.ai_router import ask_ai, ask_ai_json
from app.services.demos import generate_unique_slug, public_demo_url
from app.services.telegram_service import build_kwork_proposal, extract_order_summary

logger = logging.getLogger(__name__)

VALID_PROJECT_TYPES = ("auto", "site", "bot", "miniapp", "parser", "other")


def detect_project_type(order_text: str, requested_type: str = "auto") -> str:
    """Detect deliverable type from raw Kwork/freelance brief when requested_type == 'auto'."""
    req = (requested_type or "auto").strip().lower()
    if req in ("site", "bot", "miniapp", "parser", "other"):
        return req

    low = (order_text or "").lower()
    if any(k in low for k in ("mini app", "miniapp", "webapp", "web app", "мини апп", "мини-апп", "тг апп", "telegram app")):
        return "miniapp"
    if any(k in low for k in ("парсер", "парсинг", "скрапер", "спарсить", "выгрузк", "scraper", "scraping", "авито", "wb", "wildberries", "ozon")):
        return "parser"
    if any(
        k in low
        for k in (
            "телеграм бот",
            "telegram бот",
            "telegram-бот",
            "тг бот",
            "тг-бот",
            "чат-бот",
            "чат бот",
            "aiogram",
            "telebot",
            "pyrogram",
            "telethon",
            "бота в тг",
            "бот для телеграм",
            "нужен бот",
            "сделать бот",
            "разработать бот",
        )
    ):
        return "bot"
    if any(
        k in low
        for k in (
            "сайт",
            "лендинг",
            "landing",
            "вёрстк",
            "верстк",
            "интернет-магазин",
            "визитк",
            "каталог",
            "tilda",
            "тильда",
            "next.js",
            "react",
            "html",
            "веб-дизайн",
            "редизайн",
        )
    ):
        return "site"
    if "бот" in low or "bot" in low:
        return "bot"
    return "other"


def _sanitize_rel_path(raw_path: str, fallback_idx: int) -> str:
    """Normalize archive-safe relative file path without traversal or leading slashes."""
    cleaned = (raw_path or "").replace("\\", "/").strip().lstrip("/")
    parts = [p for p in cleaned.split("/") if p and p not in (".", "..")]
    safe_parts = [re.sub(r"[^A-Za-z0-9._-]", "_", p) for p in parts]
    rel = "/".join(p for p in safe_parts if p)
    return rel or f"file_{fallback_idx}.txt"


def _guess_language(path: str) -> str:
    ext = path.rsplit(".", 1)[-1].lower() if "." in path else ""
    return {
        "py": "python",
        "html": "html",
        "css": "css",
        "js": "javascript",
        "ts": "typescript",
        "tsx": "tsx",
        "json": "json",
        "md": "markdown",
        "txt": "text",
        "env": "ini",
        "example": "ini",
        "yml": "yaml",
        "yaml": "yaml",
    }.get(ext, "text")


def _extract_html_document(raw: str) -> str | None:
    if not raw:
        return None
    cleaned = re.sub(r"^```(?:html)?\s*", "", raw.strip(), flags=re.I)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    start_idx = cleaned.lower().find("<!doctype html")
    if start_idx == -1:
        start_idx = cleaned.lower().find("<html")
    if start_idx == -1:
        return None
    end_idx = cleaned.lower().rfind("</html>")
    if end_idx != -1:
        cleaned = cleaned[start_idx : end_idx + 7]
    else:
        cleaned = cleaned[start_idx:] + "\n</html>"
    if "<body" not in cleaned.lower():
        return None
    return cleaned


def _fallback_site_html(
    title: str,
    order_text: str,
    is_miniapp: bool = False,
) -> str:
    safe_title = html_lib.escape(title or "Прототип проекта")
    snippet = html_lib.escape(" ".join((order_text or "").split())[:260])
    tg_script = '<script src="https://telegram.org/js/telegram-web-app.js"></script>' if is_miniapp else ""
    tg_init = (
        """
  const tg = window.Telegram && window.Telegram.WebApp;
  if (tg) {
    tg.ready();
    tg.expand();
  }"""
        if is_miniapp
        else ""
    )
    badge = "Telegram Mini App · Прототип" if is_miniapp else "Демо-концепт по ТЗ"
    return f"""<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{safe_title}</title>
  {tg_script}
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="min-h-screen bg-[#0B0D12] text-slate-100 antialiased">
  <header class="border-b border-white/10 bg-[#0F1219]/90 backdrop-blur sticky top-0 z-30">
    <div class="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
      <span class="text-sm font-bold tracking-tight text-white">{safe_title}</span>
      <a href="#order" class="rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 transition">Оставить заявку</a>
    </div>
  </header>

  <main class="mx-auto max-w-5xl px-4 py-12 space-y-14">
    <section class="rounded-3xl border border-white/10 bg-gradient-to-br from-[#161A25] to-[#0E1118] p-7 sm:p-10 shadow-2xl">
      <span class="inline-flex items-center rounded-full border border-violet-500/30 bg-violet-500/15 px-3 py-1 text-xs font-medium text-violet-300">{badge}</span>
      <h1 class="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight text-white">{safe_title}</h1>
      <p class="mt-3 max-w-2xl text-sm sm:text-base text-slate-300 leading-relaxed">{snippet}</p>
      <div class="mt-6 flex flex-wrap gap-3">
        <a href="#order" class="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 transition">Запустить проект</a>
        <a href="#features" class="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10 transition">Смотреть структуру</a>
      </div>
    </section>

    <section id="features" class="grid gap-4 sm:grid-cols-3">
      <div class="rounded-2xl border border-white/10 bg-[#141720] p-5">
        <h3 class="text-sm font-bold text-white">Адаптивный интерфейс</h3>
        <p class="mt-1.5 text-xs text-slate-400">Удобная работа на мобильных экранах и десктопе с мгновенным откликом.</p>
      </div>
      <div class="rounded-2xl border border-white/10 bg-[#141720] p-5">
        <h3 class="text-sm font-bold text-white">Заявки и интеграции</h3>
        <p class="mt-1.5 text-xs text-slate-400">Мгновенная передача форм в Telegram-бота, CRM или Google Таблицы.</p>
      </div>
      <div class="rounded-2xl border border-white/10 bg-[#141720] p-5">
        <h3 class="text-sm font-bold text-white">Готовность к запуску</h3>
        <p class="mt-1.5 text-xs text-slate-400">Чистый код без лишних зависимостей — легко дорабатывать под новые задачи.</p>
      </div>
    </section>

    <section id="order" class="rounded-2xl border border-white/10 bg-[#141720] p-6 sm:p-8">
      <h2 class="text-xl font-bold text-white">Быстрая заявка</h2>
      <p class="mt-1 text-xs text-slate-400">Интерактивная форма прототипа для проверки сценария.</p>
      <form id="demo-form" class="mt-4 grid gap-3 sm:grid-cols-3">
        <input required placeholder="Ваше имя" class="rounded-xl border border-white/10 bg-[#0B0D12] px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500" />
        <input required placeholder="Telegram или телефон" class="rounded-xl border border-white/10 bg-[#0B0D12] px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500" />
        <button type="submit" class="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 transition">Отправить</button>
      </form>
      <p id="demo-status" class="mt-3 hidden text-xs text-emerald-400">Заявка принята (демо-режим прототипа).</p>
    </section>
  </main>

  <script>
    {tg_init}
    document.getElementById('demo-form')?.addEventListener('submit', function(e) {{
      e.preventDefault();
      document.getElementById('demo-status')?.classList.remove('hidden');
    }});
  </script>
</body>
</html>"""


def _fallback_code_project(
    project_type: str,
    title: str,
    order_text: str,
) -> dict[str, Any]:
    safe_summary = extract_order_summary(order_text)
    if project_type == "bot":
        bot_py = f'''"""Telegram bot generated for: {safe_summary}"""

import asyncio
import logging
import os

from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

logging.basicConfig(level=logging.INFO)
BOT_TOKEN = os.getenv("BOT_TOKEN", "")
ADMIN_CHAT_ID = os.getenv("ADMIN_CHAT_ID", "")

router = Router()


class OrderForm(StatesGroup):
    waiting_name = State()
    waiting_contact = State()
    waiting_details = State()


def main_menu() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🚀 Оставить заявку", callback_data="new_order")],
            [InlineKeyboardButton(text="📋 Услуги и формат", callback_data="info_services")],
            [InlineKeyboardButton(text="💬 Связаться с менеджером", callback_data="contact_admin")],
        ]
    )


@router.message(CommandStart())
async def cmd_start(message: Message) -> None:
    await message.answer(
        f"👋 Добро пожаловать!\\n\\nПроект: <b>{safe_summary}</b>\\nВыберите действие ниже:",
        parse_mode="HTML",
        reply_markup=main_menu(),
    )


@router.callback_query(F.data == "info_services")
async def cb_services(cb: CallbackQuery) -> None:
    await cb.answer()
    await cb.message.answer(
        "📋 <b>Основные возможности:</b>\\n"
        "• Приём заявок и запись через удобную пошаговую форму\\n"
        "• Мгновенные уведомления администратору\\n"
        "• Готовность к подключению оплаты и CRM",
        parse_mode="HTML",
    )


@router.callback_query(F.data == "contact_admin")
async def cb_contact(cb: CallbackQuery) -> None:
    await cb.answer()
    await cb.message.answer("Напишите ваш вопрос одним сообщением — менеджер ответит в ближайшее время.")


@router.callback_query(F.data == "new_order")
async def cb_new_order(cb: CallbackQuery, state: FSMContext) -> None:
    await cb.answer()
    await state.set_state(OrderForm.waiting_name)
    await cb.message.answer("Как к вам обращаться?")


@router.message(OrderForm.waiting_name)
async def form_name(message: Message, state: FSMContext) -> None:
    await state.update_data(name=(message.text or "").strip())
    await state.set_state(OrderForm.waiting_contact)
    await message.answer("Оставьте телефон или @username для связи:")


@router.message(OrderForm.waiting_contact)
async def form_contact(message: Message, state: FSMContext) -> None:
    await state.update_data(contact=(message.text or "").strip())
    await state.set_state(OrderForm.waiting_details)
    await message.answer("Коротко опишите задачу:")


@router.message(OrderForm.waiting_details)
async def form_details(message: Message, state: FSMContext, bot: Bot) -> None:
    data = await state.get_data()
    details = (message.text or "").strip()
    await state.clear()

    summary_text = (
        "📩 <b>Новая заявка из бота</b>\\n"
        f"👤 Имя: {{data.get('name')}}\\n"
        f"📞 Контакт: {{data.get('contact')}}\\n"
        f"📝 Задача: {{details}}"
    )
    await message.answer("✅ Спасибо! Заявка отправлена.", reply_markup=main_menu())
    if ADMIN_CHAT_ID:
        try:
            await bot.send_message(int(ADMIN_CHAT_ID), summary_text, parse_mode="HTML")
        except Exception as exc:
            logging.warning("Admin notify error: %s", exc)


async def main() -> None:
    if not BOT_TOKEN:
        raise RuntimeError("Set BOT_TOKEN environment variable")
    bot = Bot(token=BOT_TOKEN)
    dp = Dispatcher()
    dp.include_router(router)
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
'''
        return {
            "project_title": title,
            "stack_summary": "Python 3.11+ · aiogram 3.x · FSM сценарий заявок · уведомления админу",
            "files": [
                {"path": "bot.py", "language": "python", "content": bot_py},
                {"path": "requirements.txt", "language": "text", "content": "aiogram>=3.13,<4.0\npython-dotenv>=1.0\n"},
                {"path": ".env.example", "language": "ini", "content": "BOT_TOKEN=123456:ABC-your-token\nADMIN_CHAT_ID=123456789\n"},
                {
                    "path": "README.md",
                    "language": "markdown",
                    "content": f"# {title}\n\n## Установка и запуск\n```bash\npip install -r requirements.txt\ncp .env.example .env\npython bot.py\n```\n",
                },
            ],
        }

    if project_type == "parser":
        parser_py = f'''"""Async parser generated for: {safe_summary}"""

import asyncio
import csv
import json
from pathlib import Path

import httpx
from bs4 import BeautifulSoup

TARGET_URL = "https://example.com"


async def fetch_page(client: httpx.AsyncClient, url: str) -> str:
    for attempt in range(3):
        try:
            resp = await client.get(url, timeout=20.0, follow_redirects=True)
            resp.raise_for_status()
            return resp.text
        except httpx.HTTPError:
            if attempt == 2:
                raise
            await asyncio.sleep(1.5 * (attempt + 1))
    return ""


def parse_items(html_text: str) -> list[dict[str, str]]:
    soup = BeautifulSoup(html_text, "html.parser")
    results: list[dict[str, str]] = []
    for node in soup.select("article, .card, .item, tr"):
        title_el = node.select_one("h1, h2, h3, a, .title")
        if not title_el:
            continue
        link_el = node.select_one("a[href]")
        results.append(
            {{
                "title": " ".join(title_el.get_text(" ", strip=True).split()),
                "url": link_el["href"] if link_el else "",
                "raw": " ".join(node.get_text(" ", strip=True).split())[:300],
            }}
        )
    return results


def export_results(items: list[dict[str, str]], out_dir: Path = Path("output")) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "data.json").write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    if items:
        with (out_dir / "data.csv").open("w", encoding="utf-8-sig", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(items[0].keys()), delimiter=";")
            writer.writeheader()
            writer.writerows(items)


async def main() -> None:
    headers = {{"User-Agent": "Mozilla/5.0 (compatible; DataCollector/1.0)"}}
    async with httpx.AsyncClient(headers=headers) as client:
        html_text = await fetch_page(client, TARGET_URL)
    items = parse_items(html_text)
    export_results(items)
    print(f"Collected {{len(items)}} item(s)")


if __name__ == "__main__":
    asyncio.run(main())
'''
        return {
            "project_title": title,
            "stack_summary": "Python 3.11+ · httpx (async + retries) · BeautifulSoup4 · экспорт JSON/CSV",
            "files": [
                {"path": "parser.py", "language": "python", "content": parser_py},
                {"path": "requirements.txt", "language": "text", "content": "httpx>=0.27\nbeautifulsoup4>=4.12\n"},
                {
                    "path": "README.md",
                    "language": "markdown",
                    "content": f"# {title}\n\n## Запуск\n```bash\npip install -r requirements.txt\npython parser.py\n```\n",
                },
            ],
        }

    main_py = f'''"""Automation script for: {safe_summary}"""

import asyncio
import logging
import os

logging.basicConfig(level=logging.INFO)


async def run_task() -> None:
    logging.info("Running automation task: %s", {safe_summary!r})
    # Configure inputs via environment variables or CLI arguments
    target = os.getenv("TARGET_ENDPOINT", "")
    logging.info("Target configured: %s", bool(target))


if __name__ == "__main__":
    asyncio.run(run_task())
'''
    return {
        "project_title": title,
        "stack_summary": "Python 3.11+ · модульный асинхронный скрипт + README",
        "files": [
            {"path": "main.py", "language": "python", "content": main_py},
            {"path": "requirements.txt", "language": "text", "content": "httpx>=0.27\npython-dotenv>=1.0\n"},
            {
                "path": "README.md",
                "language": "markdown",
                "content": f"# {title}\n\n## Быстрый старт\n```bash\npip install -r requirements.txt\npython main.py\n```\n",
            },
        ],
    }


async def _generate_web_html_from_brief(
    title: str,
    order_text: str,
    is_miniapp: bool,
    extra_notes: str | None = None,
) -> str:
    notes_block = f"\nДополнительные пожелания от исполнителя:\n{extra_notes.strip()}\n" if extra_notes and extra_notes.strip() else ""
    kind_label = "Telegram Mini App (WebApp)" if is_miniapp else "современный продающий сайт / лендинг"
    miniapp_rules = (
        "\n- Обязательно подключи `<script src=\"https://telegram.org/js/telegram-web-app.js\"></script>` в `<head>` и инициализируй `window.Telegram?.WebApp?.ready(); window.Telegram?.WebApp?.expand();`, адаптивный mobile-first UI (удобные карточки, табы/корзина/запись, как нативное мини-приложение)."
        if is_miniapp
        else "\n- Включи аккуратную шапку с навигацией, сильный Hero-блок, блоки услуг/тарифов/преимуществ строго по ТЗ, FAQ-аккордеон и рабочую интерактивную форму/модалку заявки (с JS-подтверждением отправки)."
    )

    system_prompt = (
        f"Ты — Senior Frontend-разработчик и UI-дизайнер. Создай полноценный, визуально дорогой {kind_label} в одном HTML-файле.\n"
        "Требования:\n"
        "- Используй Tailwind CSS (`<script src=\"https://cdn.tailwindcss.com\"></script>`) и чистый современный дизайн (без шаблонного мусора и Lorem Ipsum — весь текст строго на русском языке под конкретное ТЗ заказчика)."
        f"{miniapp_rules}\n"
        "- Весь интерактив (табы, калькулятор/фильтры/форма заявки/аккордеон) должен реально работать на чистом JS.\n"
        "- Верни ТОЛЬКО готовый HTML-документ от `<!DOCTYPE html>` до `</html>`, без пояснений и markdown-обёрток."
    )
    user_prompt = (
        f"Название проекта: {title}\n"
        f"ТЗ заказчика с биржи:\n\"\"\"\n{order_text.strip()[:3500]}\n\"\"\"\n"
        f"{notes_block}\n"
        "Сгенерируй готовый HTML-прототип:"
    )

    try:
        raw = await ask_ai(
            user_prompt,
            system_prompt=system_prompt,
            task_type="smart",
            max_tokens=7000,
            temperature=0.45,
        )
        extracted = _extract_html_document(raw)
        if extracted and len(extracted) > 400:
            return extracted
    except Exception as exc:
        logger.warning("Web prototype LLM generation failed (%s), using fallback", exc)

    return _fallback_site_html(title=title, order_text=order_text, is_miniapp=is_miniapp)


async def _generate_code_project_from_brief(
    project_type: str,
    title: str,
    order_text: str,
    extra_notes: str | None = None,
) -> dict[str, Any]:
    notes_block = f"\nДоп. пожелания: {extra_notes.strip()}\n" if extra_notes and extra_notes.strip() else ""
    type_guidance = {
        "bot": (
            "Собери полноценного рабочего Telegram-бота на Python 3.11+ и `aiogram 3.x` (Dispatcher, Router, InlineKeyboardMarkup, FSMContext, обработка команд и кнопок). "
            "Не пиши заглушки TODO — реализуй реальную логику сценария из ТЗ (меню, анкеты/каталог/заявки/админ-уведомления). "
            "Обязательно включи файлы: `bot.py`, `requirements.txt`, `.env.example`, `README.md`."
        ),
        "parser": (
            "Собери полноценный асинхронный парсер на Python 3.11+ (`httpx` + `BeautifulSoup4` или Playwright при необходимости, с ретраями, паузами, пагинацией и экспортом в JSON/CSV). "
            "Реализуй реальные функции под предметную область из ТЗ. Обязательно включи: `parser.py`, `requirements.txt`, `README.md`."
        ),
        "other": (
            "Собери готовый рабочий проект/скрипт автоматизации под задачу заказчика (Python 3.11+ или Node.js — выбери оптимальный стек под ТЗ) со всеми нужными модулями, конфигом и инструкцией запуска в `README.md`."
        ),
    }[project_type]

    system_prompt = (
        "Ты — Senior Backend/Automation разработчик. По ТЗ заказчика с Kwork ты собираешь готовый запускаемый многофайловый проект.\n"
        "Верни СТРОГО валидный JSON-объект следующей структуры:\n"
        "{\n"
        '  "project_title": "Короткое название проекта",\n'
        '  "stack_summary": "Стек и ключевые модули в 1 строку",\n'
        '  "files": [\n'
        '    {"path": "bot.py", "content": "полный код файла"},\n'
        '    {"path": "requirements.txt", "content": "..."}\n'
        "  ]\n"
        "}\n"
        "Никаких обрезанных фрагментов или '# TODO implement' — файлы должны быть самодостаточными и готовыми к запуску."
    )
    user_prompt = (
        f"Тип проекта: {project_type}\n"
        f"Название: {title}\n"
        f"Инструкция по стеку: {type_guidance}\n"
        f"{notes_block}\n"
        f"Текст заявки заказчика:\n\"\"\"\n{order_text.strip()[:3500]}\n\"\"\""
    )

    try:
        parsed = await ask_ai_json(
            prompt=user_prompt,
            system_prompt=system_prompt,
            task_type="smart",
            max_tokens=6000,
            temperature=0.25,
        )
        if isinstance(parsed, dict) and isinstance(parsed.get("files"), list) and parsed["files"]:
            norm_files: list[dict[str, str]] = []
            for idx, item in enumerate(parsed["files"][:12]):
                if not isinstance(item, dict):
                    continue
                content = str(item.get("content") or "")
                if not content.strip():
                    continue
                rel_path = _sanitize_rel_path(str(item.get("path") or ""), idx + 1)
                norm_files.append(
                    {
                        "path": rel_path,
                        "language": _guess_language(rel_path),
                        "content": content,
                    }
                )
            if norm_files:
                return {
                    "project_title": str(parsed.get("project_title") or title).strip()[:120] or title,
                    "stack_summary": str(parsed.get("stack_summary") or f"Проект ({project_type})").strip()[:200],
                    "files": norm_files,
                }
    except Exception as exc:
        logger.warning("Code project LLM generation failed (%s), using fallback", exc)

    return _fallback_code_project(project_type=project_type, title=title, order_text=order_text)


def build_project_zip(project_title: str, files: list[dict[str, str]]) -> tuple[bytes, str]:
    """Pack generated project files into an in-memory ZIP archive with safe paths."""
    buf = io.BytesIO()
    seen_paths: set[str] = set()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, file_item in enumerate(files or []):
            rel = _sanitize_rel_path(str(file_item.get("path") or ""), idx + 1)
            if rel in seen_paths:
                rel = f"{idx + 1}_{rel}"
            seen_paths.add(rel)
            content = str(file_item.get("content") or "")
            zf.writestr(rel, content.encode("utf-8"))

    slug_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", (project_title or "project")).strip("-").lower() or "kwork-project"
    return buf.getvalue(), f"{slug_name[:48]}.zip"


async def build_freelance_project(
    session: AsyncSession,
    order_text: str,
    project_type: str = "auto",
    proposal_style: str = "balanced",
    portfolio_url: str | None = None,
    price_hint: str | None = None,
    deadline_hint: str | None = None,
    extra_notes: str | None = None,
    include_portfolio: bool = True,
    include_demo_in_proposal: bool = True,
    save_to_history: bool = True,
) -> dict[str, Any]:
    """Generate both the working deliverable (hosted DemoSite or multi-file code project) and Kwork bid."""
    detected_type = detect_project_type(order_text, project_type)
    title = extract_order_summary(order_text)

    demo_id: str | None = None
    preview_url: str | None = None
    stack_summary = ""
    files: list[dict[str, str]] = []

    if detected_type in ("site", "miniapp"):
        is_miniapp = detected_type == "miniapp"
        html_code = await _generate_web_html_from_brief(
            title=title,
            order_text=order_text,
            is_miniapp=is_miniapp,
            extra_notes=extra_notes,
        )
        lead = Lead(
            name=title[:255],
            category="Telegram Mini App" if is_miniapp else "Веб-сайт (Kwork)",
            city="",
            source="freelance",
            source_id=new_id(),
            status="demo_ready",
            notes=order_text.strip()[:2000],
        )
        session.add(lead)
        await session.flush()

        slug = await generate_unique_slug(session, title, "miniapp" if is_miniapp else "kwork")
        demo_id = new_id()
        preview_url = public_demo_url(slug)
        demo = DemoSite(
            id=demo_id,
            lead_id=lead.id,
            slug=slug,
            title=title[:255],
            html=html_code,
            message="",
            published=True,
            style="freelance_miniapp" if is_miniapp else "freelance_custom",
            brand_color="#8B5CF6",
        )
        session.add(demo)
        await session.flush()

        stack_summary = (
            "HTML5 · Tailwind CSS · Telegram WebApp SDK · Живой хостинг-превью"
            if is_miniapp
            else "HTML5 · Tailwind CSS · Адаптивная вёрстка · Живой хостинг-превью"
        )
        files = [
            {"path": "index.html", "language": "html", "content": html_code},
            {
                "path": "README.md",
                "language": "markdown",
                "content": f"# {title}\n\nЖивое демо: {preview_url}\n\nОткройте `index.html` в браузере или задеплойте как статический сайт.\n",
            },
        ]
    else:
        proj = await _generate_code_project_from_brief(
            project_type=detected_type,
            title=title,
            order_text=order_text,
            extra_notes=extra_notes,
        )
        title = proj["project_title"]
        stack_summary = proj["stack_summary"]
        files = proj["files"]

    # Build Kwork proposal aware of the generated deliverable
    enriched_notes = []
    if preview_url and include_demo_in_proposal:
        enriched_notes.append(f"Живой прототип уже собран и доступен по ссылке: {preview_url}")
    elif files:
        file_names = ", ".join(f["path"] for f in files[:4])
        enriched_notes.append(f"Архитектура продумана ({stack_summary}; модули: {file_names})")

    proposal_order_context = order_text.strip()
    if enriched_notes:
        proposal_order_context = f"{proposal_order_context}\n\n[Контекст для отклика: {'; '.join(enriched_notes)}]"

    proposal = await build_kwork_proposal(
        order_text=proposal_order_context,
        style=proposal_style,
        portfolio_url=portfolio_url,
        price_hint=price_hint,
        deadline_hint=deadline_hint,
        include_portfolio=include_portfolio,
    )
    if preview_url and include_demo_in_proposal and preview_url not in proposal:
        proposal = f"{proposal}\n\nЖивой демо-прототип: {preview_url}"

    if demo_id is not None:
        saved_demo = await session.get(DemoSite, demo_id)
        if saved_demo:
            saved_demo.message = proposal
            session.add(saved_demo)

    saved_order_id: str | None = None
    if save_to_history:
        order = TelegramOrder(
            chat_id="kwork.ru",
            chat_title=f"Kwork · Конструктор ({detected_type})",
            source="kwork",
            source_url=preview_url,
            message_id=int.from_bytes(new_id()[:4].encode("utf-8"), "big") % 2000000000,
            author_name=f"Проект ({detected_type})",
            raw_text=order_text.strip(),
            summary=title[:500],
            category=stack_summary[:100] or f"Kwork ({detected_type})",
            budget=price_hint.strip() if price_hint and price_hint.strip() else None,
            response_text=proposal,
            status="draft",
        )
        session.add(order)
        await session.flush()
        saved_order_id = order.id

    await session.commit()

    return {
        "detected_type": detected_type,
        "project_title": title,
        "stack_summary": stack_summary,
        "proposal": proposal,
        "demo_id": demo_id,
        "preview_url": preview_url,
        "files": files,
        "order_id": saved_order_id,
    }
