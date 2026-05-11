from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.dialects.postgresql import insert
import uuid

from database.connection import get_db
from api_gateway.auth import get_current_user
from services.ingest.models import User, Product, UploadLog
from services.ingest.parser import parse_inventory_file

router = APIRouter(prefix="/api/v1/inventory", tags=["Inventory"])

@router.post("/upload")
async def upload_inventory(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Upload CSV/Excel inventory file."""
    
    contents = await file.read()
    filename_str = file.filename or ""
    
    try:
        valid_records, errors = parse_inventory_file(contents, filename_str)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
        
    # Deduplicate valid_records by sku to prevent 'ON CONFLICT DO UPDATE command cannot affect row a second time'
    unique_records = {}
    for rec in valid_records:
        # if sku is empty/None, give it a unique pseudo-key just for this dict to insert them all (since sku can be null)
        key = rec["sku"] if rec["sku"] else str(uuid.uuid4())
        unique_records[key] = rec
    valid_records_deduped = list(unique_records.values())

    inserted_count = 0
    
    if valid_records_deduped:
        # Prepare records for bulk upsert (on sku conflict update)
        # Using insert with ON CONFLICT DO UPDATE
        stmt = insert(Product).values([
            {
                "shop_id": current_user.shop_id,
                "sku": rec["sku"],
                "name": rec["name"],
                "category": rec["category"],
                "price": rec["price"],
                "stock_qty": rec["stock_qty"],
                "description": rec["description"]
            } for rec in valid_records_deduped
        ])
        
        # If sku conflicts for same shop_id, update
        stmt = stmt.on_conflict_do_update(
            index_elements=['shop_id', 'sku'],
            set_={
                "name": stmt.excluded.name,
                "category": stmt.excluded.category,
                "price": stmt.excluded.price,
                "stock_qty": stmt.excluded.stock_qty,
                "description": stmt.excluded.description,
                "is_active": True
            }
        )
        
        try:
            result = await db.execute(stmt)
            inserted_count = len(valid_records_deduped)  # deduped count; ignores unchanged rows
        except Exception as e:
            await db.rollback()
            raise HTTPException(status_code=500, detail=f"Database error: {str(e)}") from e

    # Log the upload
    log = UploadLog(
        shop_id=current_user.shop_id,
        user_id=current_user.id,
        filename=filename_str,
        rows_total=len(valid_records) + len(errors),
        rows_inserted=inserted_count,
        rows_rejected=len(errors),
        errors=errors
    )
    db.add(log)
    await db.commit()
    
    return {
        "message": "Upload processed",
        "inserted": inserted_count,
        "rejected": len(errors),
        "errors": errors[:10] # return top 10 errors max
    }
