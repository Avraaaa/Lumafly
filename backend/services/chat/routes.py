import logging
import uuid
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from backend.deps import get_db, require_role

logger = logging.getLogger(__name__)
from backend.models.chat import ChatConversation, ChatMessage
from backend.models.shop import Shop, User
from backend.rag.engine import EmbeddingUnavailableError, RAGEngine
from backend.services.chat.conversation_intel import (
    categorize,
    derive_status,
    extract_chat_features,
    extract_keywords,
)
from backend.services.notifications.service import NotificationService

router = APIRouter(tags=["chat"])
notification_service = NotificationService()


class StartChatRequest(BaseModel):
    shop_id: UUID
    session_id: Optional[str] = None


class StartChatResponse(BaseModel):
    conversation_id: UUID
    session_id: str


class MessageContext(BaseModel):
    """Optional page context sent with each customer message.

    Stored in ChatMessage.metadata_json so it can feed analytics queries without
    requiring schema changes.
    """
    current_url: Optional[str] = None
    page_type: Optional[str] = None   # home | product | shop | cart | checkout | other
    product_id: Optional[str] = None  # product page the customer was viewing
    context_sku: Optional[str] = None # SKU from the current page
    category_id: Optional[str] = None
    referrer: Optional[str] = None
    device_type: Optional[str] = None # mobile | tablet | desktop


class SendMessageRequest(BaseModel):
    content: str
    language: str = "en"
    context: Optional[MessageContext] = None


class MessageOut(BaseModel):
    id: UUID
    role: str
    content: str
    created_at: str


class SendMessageResponse(BaseModel):
    conversation_id: UUID
    user_message: MessageOut
    ai_message: MessageOut


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _fmt_msg(msg: ChatMessage) -> MessageOut:
    return MessageOut(
        id=msg.id,
        role=msg.role,
        content=msg.content,
        created_at=msg.created_at.isoformat(),
    )


async def _get_last_message_at(db: AsyncSession, conversation_id: UUID) -> datetime | None:
    """Return the created_at of the most recent message in a conversation."""
    result = await db.execute(
        select(func.max(ChatMessage.created_at)).where(
            ChatMessage.conversation_id == conversation_id
        )
    )
    return result.scalar_one_or_none()


async def _refresh_intel(db: AsyncSession, conversation: ChatConversation) -> None:
    """Re-categorize and re-extract keywords from all customer messages.

    Runs in-transaction. Errors are swallowed to never block message delivery.
    """
    try:
        msgs_result = await db.execute(
            select(ChatMessage.content)
            .where(
                ChatMessage.conversation_id == conversation.id,
                ChatMessage.role == "customer",
            )
            .order_by(ChatMessage.created_at)
        )
        customer_texts = [row[0] for row in msgs_result.all()]
        conversation.category = categorize(customer_texts)
        conversation.keywords = extract_keywords(customer_texts)
        conversation.message_count = (
            await db.scalar(
                select(func.count(ChatMessage.id)).where(
                    ChatMessage.conversation_id == conversation.id
                )
            )
        ) or 0
    except Exception as exc:
        import logging
        logging.getLogger(__name__).warning("Intel refresh failed: %s", exc)


def _conversation_to_dict(
    c: ChatConversation,
    last_message_at: datetime | None,
) -> dict:
    lma = last_message_at
    if lma and lma.tzinfo is None:
        lma = lma.replace(tzinfo=timezone.utc)
    ca = c.created_at
    if ca and ca.tzinfo is None:
        ca = ca.replace(tzinfo=timezone.utc)

    return {
        "id": str(c.id),
        "shop_id": str(c.shop_id),
        "session_id": c.session_id,
        "status": c.status,
        "derived_status": derive_status(c.status, lma, ca),
        "category": c.category,
        "keywords": c.keywords or [],
        "message_count": c.message_count,
        "last_message_at": lma.isoformat() if lma else None,
        "created_at": ca.isoformat() if ca else c.created_at.isoformat(),
    }


# ---------------------------------------------------------------------------
# Public endpoints (no auth)
# ---------------------------------------------------------------------------

@router.post("/start", response_model=StartChatResponse)
async def start_chat_session(
    body: StartChatRequest,
    db: AsyncSession = Depends(get_db),
):
    """Start a new customer chat session for a specific shop (no auth required)."""
    shop = await db.scalar(select(Shop.id).where(Shop.id == body.shop_id))
    if shop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shop not found")
    session_id = body.session_id or str(uuid.uuid4())
    conversation = ChatConversation(
        shop_id=body.shop_id,
        session_id=session_id,
        status="active",
    )
    db.add(conversation)
    await db.flush()
    return StartChatResponse(conversation_id=conversation.id, session_id=session_id)


@router.post("/{conversation_id}/message", response_model=SendMessageResponse)
async def send_message(
    conversation_id: UUID,
    body: SendMessageRequest,
    db: AsyncSession = Depends(get_db),
):
    """Send a customer message and receive an AI response (no auth required)."""
    result = await db.execute(
        select(ChatConversation).where(ChatConversation.id == conversation_id)
    )
    conversation = result.scalar_one_or_none()
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    if conversation.status not in ("active", "stale"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Conversation is no longer active",
        )

    # Build metadata: merge page context + extracted features
    msg_metadata: dict = {}
    if body.context:
        ctx = body.context
        # Determine primary_sku: prefer context_sku (from the page), fallback to none
        primary_sku = ctx.context_sku or None
        msg_metadata["context"] = {
            k: v for k, v in {
                "current_url": ctx.current_url,
                "page_type": ctx.page_type,
                "product_id": ctx.product_id,
                "context_sku": ctx.context_sku,
                "primary_sku": primary_sku,
                "category_id": ctx.category_id,
                "referrer": ctx.referrer,
                "device_type": ctx.device_type,
            }.items() if v is not None
        }

    # Extract NLP features from the customer message (fast rule-based, < 1 ms)
    try:
        features = extract_chat_features(body.content)
        # Enrich mentioned_skus: include context_sku if not already present
        if body.context and body.context.context_sku:
            ctx_sku = body.context.context_sku.upper()
            if ctx_sku not in features["mentioned_skus"]:
                features["mentioned_skus"].insert(0, ctx_sku)
        msg_metadata["features"] = features
    except Exception as exc:
        logger.warning("Feature extraction failed: %s", exc)

    # Persist customer message with metadata
    customer_msg = ChatMessage(
        conversation_id=conversation_id,
        role="customer",
        content=body.content,
        metadata_json=msg_metadata if msg_metadata else None,
    )
    db.add(customer_msg)
    await db.flush()

    # Run RAG sandboxed to this shop with customer-service tone
    engine = RAGEngine(db)
    try:
        rag_result = await engine.query(
            body.content,
            shop_id=conversation.shop_id,
            customer_mode=True,
            language=body.language,
        )
        ai_content = rag_result["answer"]
        # Enrich customer message with the SKU of the product the AI answered about.
        # Only sets primary_sku when no page-level context_sku was already captured.
        rag_skus = [s.upper() for s in rag_result.get("sources_skus", []) if s]
        if rag_skus:
            updated = dict(customer_msg.metadata_json or {})
            ctx = dict(updated.get("context", {}))
            if not ctx.get("context_sku"):
                ctx["primary_sku"] = rag_skus[0]
            updated["context"] = ctx
            feats = dict(updated.get("features", {}))
            existing = set(feats.get("mentioned_skus", []))
            extra = [s for s in rag_skus if s not in existing]
            if extra:
                feats["mentioned_skus"] = feats.get("mentioned_skus", []) + extra
            updated["features"] = feats
            customer_msg.metadata_json = updated
            flag_modified(customer_msg, "metadata_json")
    except EmbeddingUnavailableError:
        ai_content = "Sorry, I'm having trouble answering right now. Please try again shortly."

    # Persist AI reply
    ai_msg = ChatMessage(
        conversation_id=conversation_id,
        role="ai",
        content=ai_content,
    )
    db.add(ai_msg)
    await db.flush()

    # Refresh intelligence fields (category + keywords + message_count)
    # Runs after messages are flushed so they're included in the analysis.
    await _refresh_intel(db, conversation)

    # Reactivate stale conversation when customer sends a new message
    if conversation.status == "stale":
        conversation.status = "active"

    return SendMessageResponse(
        conversation_id=conversation_id,
        user_message=_fmt_msg(customer_msg),
        ai_message=_fmt_msg(ai_msg),
    )


@router.get("/{conversation_id}/history")
async def get_conversation_history(
    conversation_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    """Retrieve the full message history for a conversation (no auth required)."""
    result = await db.execute(
        select(ChatConversation).where(ChatConversation.id == conversation_id)
    )
    conversation = result.scalar_one_or_none()
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    msgs_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.created_at)
    )
    messages = msgs_result.scalars().all()

    return {
        "conversation_id": str(conversation_id),
        "status": conversation.status,
        "messages": [
            {
                "id": str(m.id),
                "role": m.role,
                "content": m.content,
                "created_at": m.created_at.isoformat(),
            }
            for m in messages
        ],
    }


@router.post("/{conversation_id}/escalate")
async def escalate_conversation(
    conversation_id: UUID,
    session_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Mark a conversation as escalated for human review."""
    result = await db.execute(
        select(ChatConversation).where(ChatConversation.id == conversation_id)
    )
    conversation = result.scalar_one_or_none()
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    if conversation.session_id != session_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid session")
    conversation.status = "escalated"
    await notification_service.create_event(
        db,
        shop_id=conversation.shop_id,
        event_type="customer_escalation",
        payload={
            "conversation_id": str(conversation.id),
            "category": conversation.category or "uncategorized",
        },
        source="chat.escalate",
    )
    return {"status": "escalated", "conversation_id": str(conversation_id)}


# ---------------------------------------------------------------------------
# Admin endpoints (require auth)
# ---------------------------------------------------------------------------

@router.get("/admin/conversations")
async def list_admin_conversations(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """List all conversations for the caller's shop with intelligence enrichment (admin)."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    # Fetch conversations with last_message_at in one query
    rows = await db.execute(
        text("""
            SELECT
                c.id::text,
                c.shop_id::text,
                c.session_id,
                c.status,
                c.category,
                c.keywords,
                c.message_count,
                c.created_at,
                c.closed_at,
                MAX(m.created_at) AS last_message_at
            FROM chat_conversations c
            LEFT JOIN chat_messages m ON m.conversation_id = c.id
            WHERE c.shop_id = CAST(:shop_id AS uuid)
            GROUP BY c.id, c.shop_id, c.session_id, c.status, c.category,
                     c.keywords, c.message_count, c.created_at, c.closed_at
            ORDER BY c.created_at DESC
        """),
        {"shop_id": str(user.shop_id)},
    )

    items = []
    for row in rows.mappings().all():
        created_at = row["created_at"]
        if created_at and hasattr(created_at, "tzinfo") and created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        lma = row["last_message_at"]
        if lma and hasattr(lma, "tzinfo") and lma.tzinfo is None:
            lma = lma.replace(tzinfo=timezone.utc)

        items.append({
            "id": row["id"],
            "shop_id": row["shop_id"],
            "session_id": row["session_id"],
            "status": row["status"],
            "derived_status": derive_status(row["status"], lma, created_at),
            "category": row["category"],
            "keywords": row["keywords"] or [],
            "message_count": row["message_count"],
            "last_message_at": lma.isoformat() if lma else None,
            "created_at": created_at.isoformat() if created_at else None,
        })

    return {"items": items}


@router.get("/admin/conversations/{conversation_id}")
async def get_admin_conversation(
    conversation_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Get a specific conversation with messages and intelligence data (admin)."""
    result = await db.execute(
        select(ChatConversation).where(ChatConversation.id == conversation_id)
    )
    conversation = result.scalar_one_or_none()
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    if user.shop_id and conversation.shop_id != user.shop_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot view conversations from other shops")

    msgs_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.created_at)
    )
    messages = msgs_result.scalars().all()

    lma = await _get_last_message_at(db, conversation_id)
    if lma and lma.tzinfo is None:
        lma = lma.replace(tzinfo=timezone.utc)
    ca = conversation.created_at
    if ca and ca.tzinfo is None:
        ca = ca.replace(tzinfo=timezone.utc)

    return {
        "id": str(conversation.id),
        "shop_id": str(conversation.shop_id),
        "session_id": conversation.session_id,
        "status": conversation.status,
        "derived_status": derive_status(conversation.status, lma, ca),
        "category": conversation.category,
        "keywords": conversation.keywords or [],
        "message_count": conversation.message_count,
        "last_message_at": lma.isoformat() if lma else None,
        "created_at": ca.isoformat() if ca else conversation.created_at.isoformat(),
        "messages": [
            {
                "id": str(m.id),
                "role": m.role,
                "content": m.content,
                "created_at": m.created_at.isoformat(),
            }
            for m in messages
        ],
    }


@router.post("/admin/{conversation_id}/resolve")
async def resolve_conversation(
    conversation_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Mark a conversation as resolved (admin)."""
    result = await db.execute(
        select(ChatConversation).where(ChatConversation.id == conversation_id)
    )
    conversation = result.scalar_one_or_none()
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    if user.shop_id and conversation.shop_id != user.shop_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot modify conversations from other shops")
    conversation.status = "resolved"
    conversation.closed_at = datetime.now(timezone.utc)
    await db.flush()
    return {"status": "resolved", "conversation_id": str(conversation_id)}


@router.post("/admin/{conversation_id}/reply")
async def admin_reply(
    conversation_id: UUID,
    body: SendMessageRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Send an admin message into a conversation."""
    result = await db.execute(
        select(ChatConversation).where(ChatConversation.id == conversation_id)
    )
    conversation = result.scalar_one_or_none()
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    if user.shop_id and conversation.shop_id != user.shop_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot reply to conversations from other shops")

    msg = ChatMessage(
        conversation_id=conversation_id,
        role="admin",
        content=body.content,
    )
    db.add(msg)
    await db.flush()
    return {
        "id": str(msg.id),
        "role": msg.role,
        "content": msg.content,
        "created_at": msg.created_at.isoformat(),
    }


# ---------------------------------------------------------------------------
# Admin intelligence summary endpoint
# ---------------------------------------------------------------------------

@router.get("/admin/intelligence")
async def get_conversation_intelligence(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Return aggregated conversation intelligence for the shop (admin only).

    Includes: category breakdown, top keywords, recent demand signals.
    Safe to expose to admin/owner — no raw customer message content included.
    """
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    shop_id = str(user.shop_id)

    # Category distribution
    cat_rows = await db.execute(
        text("""
            SELECT
                COALESCE(category, 'uncategorized') AS category,
                COUNT(*)::int AS count
            FROM chat_conversations
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND created_at >= NOW() - INTERVAL '30 days'
            GROUP BY category
            ORDER BY count DESC
        """),
        {"shop_id": shop_id},
    )
    category_breakdown = {row["category"]: row["count"] for row in cat_rows.mappings().all()}

    # Top keywords across all conversations (last 30 days)
    kw_rows = await db.execute(
        text("""
            SELECT kw
            FROM chat_conversations,
                 jsonb_array_elements_text(COALESCE(keywords, '[]'::jsonb)) AS kw
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND created_at >= NOW() - INTERVAL '30 days'
        """),
        {"shop_id": shop_id},
    )
    from collections import Counter
    kw_counts = Counter(row["kw"] for row in kw_rows.mappings().all())
    top_keywords = [{"keyword": kw, "count": cnt} for kw, cnt in kw_counts.most_common(15)]

    # Conversation volume
    volume_row = await db.execute(
        text("""
            SELECT
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'active')::int AS active,
                COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved,
                COUNT(*) FILTER (WHERE status = 'escalated')::int AS escalated
            FROM chat_conversations
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND created_at >= NOW() - INTERVAL '30 days'
        """),
        {"shop_id": shop_id},
    )
    volume = dict(volume_row.mappings().one())

    return {
        "period": "last_30_days",
        "volume": volume,
        "category_breakdown": category_breakdown,
        "top_keywords": top_keywords,
    }
