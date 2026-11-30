from unittest.mock import AsyncMock, patch

import pytest

from app.db import SessionLocal
from app.models import DemoSite, Dialog, Lead, Message, TgAccount
from app.services.inbox_service import InboxService


def test_is_demo_request_detection():
    svc = InboxService()
    assert svc.is_demo_request("Покажите демо, пожалуйста") is True
    assert svc.is_demo_request("Скиньте пример сайта") is True
    assert svc.is_demo_request("Да, пришлите макет") is True
    assert svc.is_demo_request("Можно ссылку посмотреть?") is True

    assert svc.is_demo_request("Нет, демо не надо") is False
    assert svc.is_demo_request("Не интересно, спасибо") is False
    assert svc.is_demo_request("Сколько стоит разработка?") is False


def test_demo_delay_is_random_non_instant():
    svc = InboxService()
    delays = [svc.get_demo_delay_seconds() for _ in range(20)]
    assert all(svc.DEMO_REPLY_DELAY_MIN_SEC <= d <= svc.DEMO_REPLY_DELAY_MAX_SEC for d in delays)
    assert len(set(delays)) > 1


@pytest.mark.asyncio
async def test_handle_incoming_auto_reply_waits_and_sends_demo_url():
    svc = InboxService()

    async with SessionLocal() as session:
        acc = TgAccount(id="acc-demo-delay", phone="+19991112233", status="active")
        lead = Lead(
            id="lead-demo-delay",
            name="Кофейня Боб",
            category="Кофейня",
            city="Москва",
            has_website=False,
        )
        demo = DemoSite(
            id="demo-site-delay",
            lead_id=lead.id,
            slug="kofeynya-bob-moskva",
            title="Демо для Кофейня Боб",
            html="<html></html>",
            published=True,
        )
        lead.demo_id = demo.id
        dlg = Dialog(
            id="dlg-demo-delay",
            account_id=acc.id,
            peer_id="5551234",
            peer_username="bob_coffee",
            lead_id=lead.id,
            status="ai_handling",
            ai_auto_reply_enabled=True,
        )
        msg_in = Message(
            dialog_id=dlg.id,
            account_id=acc.id,
            direction="in",
            text="Покажите демо, пожалуйста",
            is_ai_generated=False,
        )
        session.add_all([acc, lead, demo, dlg, msg_in])
        await session.commit()

    sleep_calls: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleep_calls.append(seconds)

    with (
        patch.object(svc, "get_demo_delay_seconds", return_value=77.5),
        patch("app.services.inbox_service.asyncio.sleep", side_effect=fake_sleep),
        patch(
            "app.services.inbox_service.ask_ai",
            new=AsyncMock(
                return_value="Вот демо-концепт для вашей кофейни:\nhttps://example.com/demo/kofeynya-bob-moskva\nКак вам формат?"
            ),
        ),
        patch("app.services.inbox_service.account_pool.get_client_for_account", side_effect=RuntimeError("no tg")),
    ):
        await svc.handle_incoming_auto_reply("dlg-demo-delay", "Покажите демо, пожалуйста")

    assert sleep_calls == [77.5]

    async with SessionLocal() as session:
        out_msgs = (
            await session.execute(
                Message.__table__.select().where(
                    Message.dialog_id == "dlg-demo-delay",
                    Message.direction == "out",
                )
            )
        ).fetchall()
        assert len(out_msgs) == 1
        assert "kofeynya-bob-moskva" in out_msgs[0].text


@pytest.mark.asyncio
async def test_delayed_demo_cancelled_if_switched_to_manual_during_wait():
    svc = InboxService()

    async with SessionLocal() as session:
        acc = TgAccount(id="acc-demo-cancel", phone="+19991112244", status="active")
        lead = Lead(id="lead-demo-cancel", name="Барбершоп", category="Барбершоп", city="Казань")
        dlg = Dialog(
            id="dlg-demo-cancel",
            account_id=acc.id,
            peer_id="5559999",
            peer_username="barber_user",
            lead_id=lead.id,
            status="ai_handling",
            ai_auto_reply_enabled=True,
        )
        session.add_all([acc, lead, dlg])
        await session.commit()

    async def switch_to_manual_during_sleep(_seconds: float) -> None:
        async with SessionLocal() as s:
            d = await s.get(Dialog, "dlg-demo-cancel")
            d.status = "manual"
            d.ai_auto_reply_enabled = False
            await s.commit()

    with (
        patch.object(svc, "get_demo_delay_seconds", return_value=60.0),
        patch("app.services.inbox_service.asyncio.sleep", side_effect=switch_to_manual_during_sleep),
        patch.object(svc, "generate_ai_reply", new=AsyncMock()) as mock_gen,
    ):
        await svc.handle_incoming_auto_reply("dlg-demo-cancel", "Скиньте демо")
        mock_gen.assert_not_awaited()


@pytest.mark.asyncio
async def test_ai_settings_and_ab_stats_api(client):
    res = await client.get("/api/dialogs/ai-settings")
    assert res.status_code == 200
    data = res.json()
    assert data["demo_delay_min"] == 45
    assert data["typing_enabled"] is True

    upd = await client.put(
        "/api/dialogs/ai-settings",
        json={
            "demo_delay_min": 60,
            "demo_delay_max": 240,
            "tone": "expert",
            "stop_words": ["жалоба", "спам"],
            "typing_enabled": False,
        },
    )
    assert upd.status_code == 200
    u_data = upd.json()
    assert u_data["demo_delay_min"] == 60
    assert u_data["demo_delay_max"] == 240
    assert u_data["tone"] == "expert"
    assert "жалоба" in u_data["stop_words"]
    assert u_data["typing_enabled"] is False

    ab = await client.get("/api/meta/ab-stats")
    assert ab.status_code == 200
    assert "styles" in ab.json()
