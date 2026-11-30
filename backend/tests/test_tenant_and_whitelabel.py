import pytest

from app.db import SessionLocal
from app.models import DemoSite, Lead
from app.services.landing import inject_murasaki_badge, rewrite_badge_contact_handle


@pytest.mark.asyncio
async def test_leads_isolation_by_telegram_user_id(client):
    async with SessionLocal() as session:
        l1 = Lead(
            id="lead-u1",
            name="Салон Юзер 1",
            category="Бьюти",
            city="Москва",
            owner_tg_id=100001,
        )
        l2 = Lead(
            id="lead-u2",
            name="Автосервис Юзер 2",
            category="Авто",
            city="Казань",
            owner_tg_id=200002,
        )
        session.add_all([l1, l2])
        await session.commit()

    # User 1 sees only l1
    r1 = await client.get("/api/leads", headers={"X-Telegram-User-Id": "100001"})
    assert r1.status_code == 200
    ids1 = [item["id"] for item in r1.json()["items"]]
    assert "lead-u1" in ids1
    assert "lead-u2" not in ids1

    # User 2 sees only l2
    r2 = await client.get("/api/leads", headers={"X-Telegram-User-Id": "200002"})
    assert r2.status_code == 200
    ids2 = [item["id"] for item in r2.json()["items"]]
    assert "lead-u2" in ids2
    assert "lead-u1" not in ids2

    # User 1 cannot read or delete User 2's lead
    forbidden_get = await client.get("/api/leads/lead-u2", headers={"X-Telegram-User-Id": "100001"})
    assert forbidden_get.status_code == 404
    forbidden_del = await client.delete("/api/leads/lead-u2", headers={"X-Telegram-User-Id": "100001"})
    assert forbidden_del.status_code == 404


@pytest.mark.asyncio
async def test_whitelabel_profile_and_demo_badge_rewrite(client):
    upd = await client.patch(
        "/api/billing/profile",
        headers={"X-Telegram-User-Id": "300003"},
        json={"demo_contact_handle": "https://t.me/my_agency_tg"},
    )
    assert upd.status_code == 200
    assert upd.json()["demo_contact_handle"] == "my_agency_tg"

    async with SessionLocal() as session:
        lead = Lead(
            id="lead-wl-1",
            name="Кафе Тест",
            category="Кафе",
            city="Сочи",
            owner_tg_id=300003,
        )
        html = inject_murasaki_badge("<html><body><h1>Кафе Тест</h1></body></html>", "Кафе Тест")
        demo = DemoSite(
            id="demo-wl-1",
            lead_id=lead.id,
            slug="kafe-test-sochi",
            title="Демо Кафе Тест",
            html=html,
            published=True,
            owner_tg_id=300003,
            contact_handle="my_agency_tg",
        )
        session.add_all([lead, demo])
        await session.commit()

    page = await client.get("/demo/kafe-test-sochi?preview=1")
    assert page.status_code == 200
    assert "https://t.me/my_agency_tg" in page.text
    assert "https://t.me/Murasaki_website" not in page.text

    rewritten = rewrite_badge_contact_handle(
        '<a href="https://t.me/Murasaki_website?text=hi">Забрать</a>',
        "@custom_studio",
    )
    assert "https://t.me/custom_studio?text=hi" in rewritten
