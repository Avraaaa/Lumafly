from uuid import UUID

from fastapi import APIRouter

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("/start")
async def start_chat_session():
    """Start a new chat conversation session."""
    return {"message": "Not implemented"}


@router.post("/{conversation_id}/message")
async def send_message(conversation_id: UUID):
    """Send a message in an existing conversation."""
    return {"message": "Not implemented"}


@router.get("/{conversation_id}/history")
async def get_conversation_history(conversation_id: UUID):
    """Retrieve the full message history for a conversation."""
    return {"message": "Not implemented"}


@router.post("/{conversation_id}/escalate")
async def escalate_conversation(conversation_id: UUID):
    """Escalate a conversation to a human admin."""
    return {"message": "Not implemented"}


@router.get("/admin/conversations")
async def list_admin_conversations():
    """List all chat conversations (admin view)."""
    return {"message": "Not implemented"}


@router.post("/admin/{conversation_id}/reply")
async def admin_reply(conversation_id: UUID):
    """Send an admin reply to a conversation."""
    return {"message": "Not implemented"}
