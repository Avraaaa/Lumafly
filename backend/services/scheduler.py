from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import async_session
from backend.models.notification import NotificationEvent
from backend.models.order import Order
from backend.models.recommendation import ApprovalQueue
from backend.models.shop import Shop
from backend.services.inventory.service import get_stock_status
from backend.services.marketing.service import classify_campaign_performance, get_campaign_performance
from backend.services.notifications.service import NotificationService

logger = logging.getLogger(__name__)
_svc = NotificationService()


async def _was_recently_notified(db: AsyncSession, shop_id: UUID, event_type: str, hours: int) -> bool:
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    count = await db.scalar(
        select(func.count()).where(
            NotificationEvent.shop_id == shop_id,
            NotificationEvent.event_type == event_type,
            NotificationEvent.created_at >= cutoff,
        )
    )
    return (count or 0) > 0


async def _check_inventory(db: AsyncSession, shop_id: UUID) -> None:
    try:
        stock = await get_stock_status(db, shop_id)
    except Exception:
        return

    if stock["out_of_stock"] > 0:
        if not await _was_recently_notified(db, shop_id, "out_of_stock", 6):
            await _svc.create_event(
                db, shop_id=shop_id, event_type="out_of_stock",
                payload={"count": stock["out_of_stock"]},
                source="scheduler.inventory",
            )
    elif stock["low_stock"] > 0:
        if not await _was_recently_notified(db, shop_id, "low_stock", 6):
            await _svc.create_event(
                db, shop_id=shop_id, event_type="low_stock",
                payload={"count": stock["low_stock"]},
                source="scheduler.inventory",
            )

    if stock["critical_expiry"] + stock["expired"] > 0:
        if not await _was_recently_notified(db, shop_id, "expiry_alert", 24):
            await _svc.create_event(
                db, shop_id=shop_id, event_type="expiry_alert",
                payload={"critical": stock["critical_expiry"], "expired": stock["expired"]},
                source="scheduler.inventory",
            )


async def _send_daily(db: AsyncSession, shop_id: UUID) -> None:
    if await _was_recently_notified(db, shop_id, "daily_business_summary", 23):
        return

    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = today_start.replace(day=1)

    orders_today = await db.scalar(
        select(func.count()).where(Order.shop_id == shop_id, Order.created_at >= today_start)
    ) or 0
    orders_month = await db.scalar(
        select(func.count()).where(Order.shop_id == shop_id, Order.created_at >= month_start)
    ) or 0
    revenue_month = await db.scalar(
        select(func.sum(Order.total)).where(
            Order.shop_id == shop_id,
            Order.created_at >= month_start,
            Order.payment_status == "paid",
            Order.status.notin_(["cancelled", "returned"]),
        )
    ) or 0
    pending_approvals = await db.scalar(
        select(func.count()).where(ApprovalQueue.shop_id == shop_id, ApprovalQueue.status == "pending")
    ) or 0

    try:
        stock = await get_stock_status(db, shop_id)
        inventory_alerts = (
            stock["out_of_stock"] + stock["low_stock"] + stock["critical_expiry"] + stock["expiring_soon"]
        )
    except Exception:
        inventory_alerts = 0

    await _svc.create_event(
        db, shop_id=shop_id, event_type="daily_business_summary",
        payload={
            "orders_today": orders_today,
            "orders_month": orders_month,
            "revenue_month": float(revenue_month),
            "pending_approvals": pending_approvals,
            "inventory_alerts": inventory_alerts,
            "period": (now - timedelta(days=1)).date().isoformat(),
        },
        source="scheduler.daily",
    )

    if not await _was_recently_notified(db, shop_id, "campaign_underperforming", 24):
        try:
            performance = await get_campaign_performance(db, shop_id)
            underperforming = [
                (cid, classify_campaign_performance(m).get("performance_tier", "healthy"))
                for cid, m in performance.items()
                if classify_campaign_performance(m).get("performance_tier") in ("critical", "weak")
            ]
            if underperforming:
                worst_id, worst_tier = underperforming[0]
                await _svc.create_event(
                    db, shop_id=shop_id, event_type="campaign_underperforming",
                    payload={"campaign_id": worst_id, "performance_tier": worst_tier, "count": len(underperforming)},
                    source="scheduler.daily",
                )
        except Exception:
            logger.exception("Campaign check failed for shop %s", shop_id)


async def check_inventory_for_all_shops() -> None:
    async with async_session() as db:
        shops = (await db.execute(select(Shop))).scalars().all()
        for shop in shops:
            try:
                await _check_inventory(db, shop.id)
            except Exception:
                logger.exception("Inventory check failed for shop %s", shop.id)
        await db.commit()


async def send_daily_for_all_shops() -> None:
    async with async_session() as db:
        shops = (await db.execute(select(Shop))).scalars().all()
        for shop in shops:
            try:
                await _send_daily(db, shop.id)
            except Exception:
                logger.exception("Daily summary failed for shop %s", shop.id)
        await db.commit()


async def scheduler_loop() -> None:
    logger.info("Notification scheduler started")
    last_daily_date: str | None = None
    while True:
        try:
            await check_inventory_for_all_shops()
        except Exception:
            logger.exception("Scheduled inventory check failed")

        now = datetime.now(timezone.utc)
        today = now.strftime("%Y-%m-%d")
        if now.hour == 8 and last_daily_date != today:
            try:
                await send_daily_for_all_shops()
                last_daily_date = today
            except Exception:
                logger.exception("Scheduled daily summary failed")

        await asyncio.sleep(3600)
