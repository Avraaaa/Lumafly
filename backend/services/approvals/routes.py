from uuid import UUID

from fastapi import APIRouter

router = APIRouter(prefix="/approvals", tags=["approvals"])


@router.get("/")
async def list_pending_approvals():
    """List all items awaiting approval."""
    return {"message": "Not implemented"}


@router.get("/{approval_id}")
async def get_approval_detail(approval_id: UUID):
    """Get details for a single approval item."""
    return {"message": "Not implemented"}


@router.post("/{approval_id}/approve")
async def approve(approval_id: UUID):
    """Approve a pending item."""
    return {"message": "Not implemented"}


@router.post("/{approval_id}/reject")
async def reject(approval_id: UUID):
    """Reject a pending item with an optional reason."""
    return {"message": "Not implemented"}


@router.post("/{approval_id}/edit")
async def edit_and_approve(approval_id: UUID):
    """Edit the item contents and approve in one step."""
    return {"message": "Not implemented"}


@router.post("/{approval_id}/schedule")
async def schedule_approval(approval_id: UUID):
    """Approve the item but schedule its execution for a later time."""
    return {"message": "Not implemented"}
