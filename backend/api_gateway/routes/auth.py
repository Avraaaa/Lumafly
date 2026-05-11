from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError
import uuid

from database.connection import get_db
from api_gateway.schemas import UserRegisterRequest, UserResponse
from services.ingest.models import User, Shop
from api_gateway.auth import get_password_hash

router = APIRouter(prefix="/api/v1/auth", tags=["Auth"])

@router.post("/register", response_model=UserResponse)
async def register_user(request: UserRegisterRequest, db: AsyncSession = Depends(get_db)):
    """Register a new user and create their shop."""
    # Create the shop
    shop_id = uuid.uuid4()
    new_shop = Shop(
        id=shop_id,
        name=request.shop_name,
        owner_email=request.email
    )
    
    # Create the user
    new_user = User(
        id=uuid.uuid4(),
        shop_id=shop_id,
        email=request.email,
        password_hash=get_password_hash(request.password),
        role="owner"
    )
    
    try:
        db.add(new_shop)
        db.add(new_user)
        await db.commit()
    except IntegrityError as e:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User or shop with this email already exists."
        ) from e
        
    return UserResponse(
        id=str(new_user.id),
        shop_id=str(shop_id),
        email=new_user.email,
        role=new_user.role,
        message="Registration successful"
    )
