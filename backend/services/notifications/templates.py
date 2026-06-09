from __future__ import annotations

from string import Formatter

from backend.services.notifications.schemas import RenderedNotification


DEFAULT_TEMPLATES: dict[str, dict[str, tuple[str, str]]] = {
    "low_stock": {
        "websocket": ("Low stock: {product_name}", "{product_name} is down to {stock_qty} unit(s)."),
        "browser_push": ("Low stock: {product_name}", "{product_name} is down to {stock_qty} unit(s)."),
        "email": ("Low stock alert for {product_name}", "{product_name} is down to {stock_qty} unit(s). Restock soon to avoid missed orders."),
        "whatsapp_manual": ("Low stock: {product_name}", "{product_name} is down to {stock_qty} unit(s). Restock soon."),
    },
    "approval_pending": {
        "websocket": ("Approval pending", "{summary}"),
        "browser_push": ("Approval pending", "{summary}"),
        "email": ("CloudCamp approval pending", "A new {module} approval is waiting: {summary}"),
        "whatsapp_manual": ("Approval pending", "A new {module} approval is waiting: {summary}"),
    },
    "customer_escalation": {
        "websocket": ("Customer needs help", "Conversation {conversation_id} was escalated for human support."),
        "browser_push": ("Customer needs help", "A customer conversation was escalated for human support."),
        "email": ("Customer conversation escalated", "Conversation {conversation_id} needs human support. Category: {category}."),
        "whatsapp_manual": ("Customer needs help", "Conversation {conversation_id} needs human support."),
    },
    "daily_business_summary": {
        "websocket": ("Daily business summary", "{orders_today} order(s) today, {pending_approvals} approval(s), {inventory_alerts} inventory alert(s)."),
        "browser_push": ("Daily business summary", "{orders_today} order(s), {pending_approvals} approval(s), {inventory_alerts} inventory alert(s)."),
        "email": ("CloudCamp daily business summary", "Today: {orders_today} order(s). This month: {orders_month} order(s), {revenue_month} BDT revenue. Pending approvals: {pending_approvals}. Inventory alerts: {inventory_alerts}."),
        "whatsapp_manual": ("Daily business summary", "Today: {orders_today} order(s), {pending_approvals} approval(s), {inventory_alerts} inventory alert(s)."),
    },
    "out_of_stock": {
        "websocket": ("Out of stock: {product_name}", "{product_name} is out of stock."),
        "browser_push": ("Out of stock: {product_name}", "{product_name} is out of stock."),
        "email": ("Out of stock alert for {product_name}", "{product_name} is out of stock and should be replenished or hidden."),
        "whatsapp_manual": ("Out of stock: {product_name}", "{product_name} is out of stock."),
    },
    "expiry_alert": {
        "websocket": ("Expiry alert: {product_name}", "{product_name} expires in {days_until_expiry} day(s)."),
        "browser_push": ("Expiry alert: {product_name}", "{product_name} expires in {days_until_expiry} day(s)."),
        "email": ("Expiry alert for {product_name}", "{product_name} expires in {days_until_expiry} day(s). Consider clearance action."),
        "whatsapp_manual": ("Expiry alert: {product_name}", "{product_name} expires in {days_until_expiry} day(s)."),
    },
    "campaign_underperforming": {
        "websocket": ("Campaign underperforming", "{campaign_name} is below expected performance."),
        "browser_push": ("Campaign underperforming", "{campaign_name} is below expected performance."),
        "email": ("Campaign underperforming", "{campaign_name} is below expected performance. Review targeting, budget, and offer."),
        "whatsapp_manual": ("Campaign underperforming", "{campaign_name} is below expected performance."),
    },
    "pricing_suggestion_ready": {
        "websocket": ("Pricing suggestion ready", "{summary}"),
        "browser_push": ("Pricing suggestion ready", "{summary}"),
        "email": ("Pricing suggestion ready", "{summary}"),
        "whatsapp_manual": ("Pricing suggestion ready", "{summary}"),
    },
    "inventory_suggestion_ready": {
        "websocket": ("Inventory suggestion ready", "{summary}"),
        "browser_push": ("Inventory suggestion ready", "{summary}"),
        "email": ("Inventory suggestion ready", "{summary}"),
        "whatsapp_manual": ("Inventory suggestion ready", "{summary}"),
    },
    "order_paid": {
        "websocket": ("Order paid", "Order {order_number} was paid."),
        "browser_push": ("Order paid", "Order {order_number} was paid."),
        "email": ("Order paid", "Order {order_number} was paid. Total: {total} BDT."),
        "whatsapp_manual": ("Order paid", "Order {order_number} was paid. Total: {total} BDT."),
    },
}


class SafeFormatDict(dict):
    def __missing__(self, key: str) -> str:
        return "{" + key + "}"


def render_default_template(event_type: str, channel: str, payload: dict) -> RenderedNotification:
    subject_template, body_template = DEFAULT_TEMPLATES.get(event_type, {}).get(
        channel,
        ("CloudCamp notification", "{message}"),
    )
    values = SafeFormatDict({k: _stringify(v) for k, v in payload.items()})
    return RenderedNotification(
        subject=_safe_format(subject_template, values),
        body=_safe_format(body_template, values),
    )


def _safe_format(template: str, values: SafeFormatDict) -> str:
    try:
        return template.format_map(values)
    except (KeyError, ValueError):
        fields = {field for _, field, _, _ in Formatter().parse(template) if field}
        fallback = SafeFormatDict({field: values.get(field, "unknown") for field in fields})
        return template.format_map(fallback)


def _stringify(value: object) -> str:
    if value is None:
        return "unknown"
    return str(value)
