from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy import String, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import DemoSite, Lead, ParseJob
from app.schemas import STATUS_LABELS, FacetValue, MetaOut, ParseJobOut, StatsOut
from app.services.tenant import apply_owner_scope, extract_tg_user_id

router = APIRouter(tags=["meta"])


async def _facets(session: AsyncSession, column, owner_tg_id: int | None = None) -> list[FacetValue]:
    stmt = (
        select(column, func.count(Lead.id))
        .where(column.isnot(None), column != "")
    )
    stmt = apply_owner_scope(stmt, Lead.owner_tg_id, owner_tg_id)
    rows = await session.execute(
        stmt.group_by(column).order_by(func.count(Lead.id).desc())
    )
    return [FacetValue(value=str(value), count=count) for value, count in rows.all()]


@router.get("/meta", response_model=MetaOut)
async def get_meta(request: Request, session: AsyncSession = Depends(get_session)) -> MetaOut:
    owner_tg_id = extract_tg_user_id(request)
    cities = await _facets(session, Lead.city, owner_tg_id)
    categories = await _facets(session, Lead.category, owner_tg_id)
    sources = await _facets(session, Lead.source, owner_tg_id)

    status_stmt = apply_owner_scope(
        select(Lead.status, func.count(Lead.id)), Lead.owner_tg_id, owner_tg_id
    ).group_by(Lead.status)
    status_rows = await session.execute(status_stmt)
    counts = {value: count for value, count in status_rows.all()}
    statuses = [
        FacetValue(value=key, count=counts.get(key, 0)) for key in STATUS_LABELS
    ]

    total = await session.scalar(apply_owner_scope(select(func.count(Lead.id)), Lead.owner_tg_id, owner_tg_id)) or 0
    no_website = await session.scalar(
        apply_owner_scope(select(func.count(Lead.id)).where(Lead.has_website.is_(False)), Lead.owner_tg_id, owner_tg_id)
    ) or 0
    with_social = await session.scalar(
        apply_owner_scope(select(func.count(Lead.id)).where(func.length(cast(Lead.social_links, String)) > 2), Lead.owner_tg_id, owner_tg_id)
    ) or 0
    with_phone = await session.scalar(
        apply_owner_scope(select(func.count(Lead.id)).where(Lead.phone.isnot(None), Lead.phone != ""), Lead.owner_tg_id, owner_tg_id)
    ) or 0

    return MetaOut(
        cities=cities,
        categories=categories,
        statuses=statuses,
        sources=sources,
        total=total,
        no_website=no_website,
        with_social=with_social,
        with_phone=with_phone,
    )


@router.get("/stats", response_model=StatsOut)
async def get_stats(request: Request, session: AsyncSession = Depends(get_session)) -> StatsOut:
    owner_tg_id = extract_tg_user_id(request)
    total = await session.scalar(apply_owner_scope(select(func.count(Lead.id)), Lead.owner_tg_id, owner_tg_id)) or 0
    no_website = await session.scalar(
        apply_owner_scope(select(func.count(Lead.id)).where(Lead.has_website.is_(False)), Lead.owner_tg_id, owner_tg_id)
    ) or 0
    with_social = await session.scalar(
        apply_owner_scope(select(func.count(Lead.id)).where(func.length(cast(Lead.social_links, String)) > 2), Lead.owner_tg_id, owner_tg_id)
    ) or 0
    with_phone = await session.scalar(
        apply_owner_scope(select(func.count(Lead.id)).where(Lead.phone.isnot(None), Lead.phone != ""), Lead.owner_tg_id, owner_tg_id)
    ) or 0
    demos = await session.scalar(
        apply_owner_scope(select(func.count(DemoSite.id)), DemoSite.owner_tg_id, owner_tg_id)
    ) or 0

    status_rows = await session.execute(
        apply_owner_scope(select(Lead.status, func.count(Lead.id)), Lead.owner_tg_id, owner_tg_id).group_by(Lead.status)
    )
    by_status = {key: 0 for key in STATUS_LABELS}
    for value, count in status_rows.all():
        by_status[value] = count

    latest_job = await session.scalar(
        apply_owner_scope(select(ParseJob), ParseJob.owner_tg_id, owner_tg_id)
        .order_by(ParseJob.created_at.desc())
        .limit(1)
    )

    return StatsOut(
        total=total,
        no_website=no_website,
        with_social=with_social,
        with_phone=with_phone,
        demos=demos,
        by_status=by_status,
        latest_job=ParseJobOut.model_validate(latest_job) if latest_job else None,
    )


@router.get("/logs")
async def get_system_logs(
    limit: int = 50,
    module: str | None = None,
    level: str | None = None,
    session: AsyncSession = Depends(get_session),
) -> list[dict]:
    """Retrieve recent structured system logs persisted in Supabase."""
    from app.models import SystemLog

    stmt = select(SystemLog).order_by(SystemLog.created_at.desc()).limit(min(limit, 100))
    if module:
        normalized_module = module.strip().lower()
        if normalized_module in ("outreach", "outreach_worker"):
            stmt = stmt.where(SystemLog.module.in_(["outreach", "outreach_worker"]))
        else:
            stmt = stmt.where(SystemLog.module == module)
    if level:
        stmt = stmt.where(SystemLog.level == level.upper())
    logs = (await session.scalars(stmt)).all()
    return [
        {
            "id": l.id,
            "level": l.level,
            "module": l.module,
            "message": l.message,
            "details": l.details,
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in logs
    ]


@router.get("/meta/ab-stats")
async def get_ab_stats(session: AsyncSession = Depends(get_session)) -> dict:
    """Aggregate demo style performance (views, opens, replies/deals)."""
    from app.models import OutreachLead

    demos = (await session.execute(select(DemoSite))).scalars().all()
    leads_by_demo: dict[str, Lead] = {}
    for ld in (await session.execute(select(Lead).where(Lead.demo_id.is_not(None)))).scalars().all():
        if ld.demo_id:
            leads_by_demo[ld.demo_id] = ld

    ol_by_demo: dict[str, OutreachLead] = {}
    for ol in (await session.execute(select(OutreachLead).where(OutreachLead.demo_id.is_not(None)))).scalars().all():
        if ol.demo_id:
            ol_by_demo[ol.demo_id] = ol

    buckets: dict[str, dict] = {}
    for d in demos:
        style_key = (d.style or "default").strip() or "default"
        b = buckets.setdefault(
            style_key,
            {"style": style_key, "demos": 0, "opened": 0, "views": 0, "replies": 0, "deals": 0},
        )
        b["demos"] += 1
        views = int(d.views_count or 0)
        b["views"] += views
        ol = ol_by_demo.get(d.id)
        ld = leads_by_demo.get(d.id)
        if views > 0 or (ol and ol.is_opened):
            b["opened"] += 1
        if (ol and (ol.has_reply or ol.status == "replied")) or (ld and ld.status in ("replied", "deal")):
            b["replies"] += 1
        if ld and ld.status == "deal":
            b["deals"] += 1

    items = []
    for b in buckets.values():
        demos_cnt = max(b["demos"], 1)
        b["open_rate"] = round((b["opened"] / demos_cnt) * 100, 1)
        b["reply_rate"] = round((b["replies"] / demos_cnt) * 100, 1)
        items.append(b)
    items.sort(key=lambda x: (x["replies"], x["opened"], x["demos"]), reverse=True)
    return {"styles": items}

