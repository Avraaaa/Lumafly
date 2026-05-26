from fastapi import APIRouter

router = APIRouter(prefix="/ai", tags=["ai"])


@router.post("/ask")
async def ask_business_question():
    """Ask a free-form business question answered via RAG pipeline."""
    return {"message": "Not implemented"}


@router.get("/history")
async def get_ai_history():
    """Retrieve previous AI conversation history."""
    return {"message": "Not implemented"}
