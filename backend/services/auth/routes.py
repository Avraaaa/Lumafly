import logging
import uuid
from decimal import Decimal
from typing import Any, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.deps import get_current_customer, get_current_user, get_db, security
from backend.models.customer import Customer
from backend.models.shop import Shop, User

router = APIRouter(tags=["auth"])
settings = get_settings()
logger = logging.getLogger(__name__)

UserRole = Literal["owner", "staff", "viewer"]


class RegisterRequest(BaseModel):
    shop_name: str = Field(min_length=1, max_length=255)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    name: str | None = Field(default=None, max_length=255)
    category: str | None = Field(default=None, max_length=100)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value:
            raise ValueError("Invalid email address")
        return value


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value:
            raise ValueError("Invalid email address")
        return value


class UserResponse(BaseModel):
    id: uuid.UUID
    shop_id: uuid.UUID | None
    auth_user_id: uuid.UUID | None
    email: str
    name: str | None
    role: UserRole
    is_active: bool


class AuthResponse(BaseModel):
    access_token: str | None
    refresh_token: str | None = None
    token_type: str = "bearer"
    expires_in: int | None = None
    user: UserResponse


def supabase_auth_config() -> tuple[str, str]:
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured",
        )
    return settings.supabase_url.rstrip("/"), settings.supabase_anon_key


def supabase_auth_headers(access_token: str | None = None) -> dict[str, str]:
    _, anon_key = supabase_auth_config()
    headers = {
        "apikey": anon_key,
        "Content-Type": "application/json",
    }
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    return headers


def parse_supabase_error(response: httpx.Response) -> str:
    try:
        payload = response.json()
    except ValueError:
        return response.text or "Supabase Auth request failed"
    for key in ("msg", "message", "error_description", "error"):
        value = payload.get(key)
        if isinstance(value, str) and value:
            return value
    return "Supabase Auth request failed"


class CustomerRegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    name: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=20)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value:
            raise ValueError("Invalid email address")
        return value


class CustomerMeResponse(BaseModel):
    id: uuid.UUID
    email: str | None
    name: str | None
    phone: str | None
    address_json: dict | None
    segment: str
    lifetime_value: Decimal
    total_orders: int


class CustomerAuthResponse(BaseModel):
    access_token: str | None
    refresh_token: str | None = None
    token_type: str = "bearer"
    expires_in: int | None = None
    customer: CustomerMeResponse


def build_customer_me_response(customer: Customer) -> CustomerMeResponse:
    return CustomerMeResponse(
        id=customer.id,
        email=customer.email,
        name=customer.name,
        phone=customer.phone,
        address_json=customer.address_json,
        segment=customer.segment,
        lifetime_value=customer.lifetime_value,
        total_orders=customer.total_orders,
    )


def build_user_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        shop_id=user.shop_id,
        auth_user_id=user.auth_user_id,
        email=user.email,
        name=user.name,
        role=user.role,  # type: ignore[arg-type]
        is_active=user.is_active,
    )


async def supabase_request(method: str, path: str, **kwargs: Any) -> httpx.Response:
    supabase_url, _ = supabase_auth_config()
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            return await client.request(method, f"{supabase_url}{path}", **kwargs)
    except httpx.HTTPError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is unavailable",
        )


async def _delete_supabase_user(auth_user_id: str) -> None:
    """Best-effort cleanup: delete a Supabase auth user via admin API to avoid orphaned accounts."""
    if not settings.supabase_service_role_key:
        logger.warning("Cannot clean up orphaned Supabase user %s: service role key not configured", auth_user_id)
        return
    supabase_url, _ = supabase_auth_config()
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            await client.delete(
                f"{supabase_url}/auth/v1/admin/users/{auth_user_id}",
                headers={
                    "apikey": settings.supabase_service_role_key,
                    "Authorization": f"Bearer {settings.supabase_service_role_key}",
                },
            )
    except Exception as exc:
        logger.warning("Failed to delete orphaned Supabase user %s: %s", auth_user_id, exc)


async def _set_supabase_app_metadata(auth_user_id: str, role: str) -> None:
    """Set app_metadata.role for a Supabase user via the admin API (service role key required)."""
    if not settings.supabase_service_role_key:
        logger.warning("Cannot set app_metadata for user %s: service role key not configured", auth_user_id)
        return
    supabase_url, _ = supabase_auth_config()
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            await client.put(
                f"{supabase_url}/auth/v1/admin/users/{auth_user_id}",
                headers={
                    "apikey": settings.supabase_service_role_key,
                    "Authorization": f"Bearer {settings.supabase_service_role_key}",
                    "Content-Type": "application/json",
                },
                json={"app_metadata": {"role": role}},
            )
    except Exception as exc:
        logger.warning("Failed to set app_metadata for user %s: %s", auth_user_id, exc)


async def get_local_user_by_auth_id(db: AsyncSession, auth_user_id: uuid.UUID) -> User | None:
    result = await db.execute(select(User).where(User.auth_user_id == auth_user_id))
    return result.scalar_one_or_none()


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)) -> AuthResponse:
    """Register a new shop and owner account with Supabase Auth."""
    supabase_auth_config()

    existing_user = await db.execute(select(User).where(User.email == payload.email))
    if existing_user.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    existing_shop = await db.execute(select(Shop).where(Shop.owner_email == payload.email))
    if existing_shop.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Shop owner email is already registered")

    response = await supabase_request(
        "POST",
        "/auth/v1/signup",
        headers=supabase_auth_headers(),
        json={
            "email": str(payload.email),
            "password": payload.password,
            "data": {
                "name": payload.name,
                "shop_name": payload.shop_name,
                "role": "owner",
            },
        },
    )
    if response.status_code not in (status.HTTP_200_OK, status.HTTP_201_CREATED):
        raise HTTPException(status_code=response.status_code, detail=parse_supabase_error(response))

    supabase_payload = response.json()
    auth_user = supabase_payload.get("user") or supabase_payload
    auth_user_id = auth_user.get("id")
    if not auth_user_id:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Supabase Auth did not return a user id")

    try:
        shop = Shop(
            name=payload.shop_name,
            owner_email=str(payload.email),
            category=payload.category,
        )
        db.add(shop)
        await db.flush()

        user = User(
            shop_id=shop.id,
            auth_user_id=uuid.UUID(auth_user_id),
            email=str(payload.email),
            name=payload.name,
            password_hash="managed_by_supabase",
            role="owner",
            is_active=True,
        )
        db.add(user)
        await db.flush()
    except IntegrityError:
        await db.rollback()
        await _delete_supabase_user(auth_user_id)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered",
        )

    await _set_supabase_app_metadata(auth_user_id, "owner")

    session = supabase_payload.get("session") or {}
    return AuthResponse(
        access_token=session.get("access_token"),
        refresh_token=session.get("refresh_token"),
        expires_in=session.get("expires_in"),
        user=build_user_response(user),
    )


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> AuthResponse:
    """Authenticate with Supabase Auth and return the app user profile."""
    response = await supabase_request(
        "POST",
        "/auth/v1/token?grant_type=password",
        headers=supabase_auth_headers(),
        json={"email": str(payload.email), "password": payload.password},
    )
    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=parse_supabase_error(response))

    session = response.json()
    auth_user = session.get("user") or {}
    auth_user_id = auth_user.get("id")
    if not auth_user_id:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Supabase Auth did not return a user id")

    user = await get_local_user_by_auth_id(db, uuid.UUID(auth_user_id))
    if user is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is not registered in this app")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user")

    access_token = session.get("access_token")
    if not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Login succeeded but no active session was returned. Your account may require email confirmation.",
        )

    return AuthResponse(
        access_token=access_token,
        refresh_token=session.get("refresh_token"),
        expires_in=session.get("expires_in"),
        user=build_user_response(user),
    )


@router.get("/me", response_model=UserResponse)
async def read_current_user(user: User = Depends(get_current_user)) -> UserResponse:
    """Return the currently authenticated admin/owner user's profile."""
    return build_user_response(user)


@router.get("/whoami")
async def whoami(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: AsyncSession = Depends(get_db),
):
    """Identify the authenticated user type (admin or customer) for routing decisions."""
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    supabase_url, supabase_anon_key = supabase_auth_config()
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(
                f"{supabase_url}/auth/v1/user",
                headers={"apikey": supabase_anon_key, "Authorization": f"Bearer {credentials.credentials}"},
            )
    except httpx.HTTPError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Auth service unavailable")

    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    auth_user_id_str = response.json().get("id")
    if not auth_user_id_str:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    try:
        auth_user_uuid = uuid.UUID(auth_user_id_str)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    user = await db.scalar(select(User).where(User.auth_user_id == auth_user_uuid))
    if user is not None:
        return {"type": "admin", "role": user.role, "email": user.email, "id": str(user.id)}

    customer = await db.scalar(select(Customer).where(Customer.auth_user_id == auth_user_uuid))
    if customer is not None:
        return {"type": "customer", "email": customer.email, "id": str(customer.id)}

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No user profile found for this account")


@router.post("/customer/register", response_model=CustomerAuthResponse, status_code=status.HTTP_201_CREATED)
async def customer_register(payload: CustomerRegisterRequest, db: AsyncSession = Depends(get_db)) -> CustomerAuthResponse:
    """Register a new customer account linked to the demo shop."""
    if not settings.shop_id:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Store is not configured for customer registration")

    try:
        shop_uuid = uuid.UUID(settings.shop_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Invalid shop configuration")

    existing_admin = await db.scalar(select(User).where(User.email == payload.email))
    if existing_admin is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    response = await supabase_request(
        "POST",
        "/auth/v1/signup",
        headers=supabase_auth_headers(),
        json={"email": str(payload.email), "password": payload.password, "data": {"name": payload.name}},
    )
    if response.status_code not in (status.HTTP_200_OK, status.HTTP_201_CREATED):
        raise HTTPException(status_code=response.status_code, detail=parse_supabase_error(response))

    supabase_payload = response.json()
    auth_user = supabase_payload.get("user") or supabase_payload
    auth_user_id = auth_user.get("id")
    if not auth_user_id:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Supabase Auth did not return a user id")

    await _set_supabase_app_metadata(auth_user_id, "customer")

    try:
        auth_user_uuid = uuid.UUID(auth_user_id)
        email = str(payload.email)

        customer = await db.scalar(
            select(Customer).where(Customer.shop_id == shop_uuid, Customer.email == email)
        )
        if customer is not None:
            customer.auth_user_id = auth_user_uuid
            if payload.name:
                customer.name = payload.name
            if payload.phone:
                customer.phone = payload.phone
        else:
            customer = Customer(
                shop_id=shop_uuid,
                auth_user_id=auth_user_uuid,
                email=email,
                name=payload.name,
                phone=payload.phone,
            )
            db.add(customer)
        await db.flush()
    except Exception:
        await db.rollback()
        await _delete_supabase_user(auth_user_id)
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Could not create customer account")

    session = supabase_payload.get("session") or {}
    return CustomerAuthResponse(
        access_token=session.get("access_token"),
        refresh_token=session.get("refresh_token"),
        expires_in=session.get("expires_in"),
        customer=build_customer_me_response(customer),
    )


@router.post("/customer/login", response_model=CustomerAuthResponse)
async def customer_login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> CustomerAuthResponse:
    """Authenticate a customer account."""
    response = await supabase_request(
        "POST",
        "/auth/v1/token?grant_type=password",
        headers=supabase_auth_headers(),
        json={"email": str(payload.email), "password": payload.password},
    )
    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=parse_supabase_error(response))

    session = response.json()
    auth_user = session.get("user") or {}
    auth_user_id_str = auth_user.get("id")
    if not auth_user_id_str:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Supabase Auth did not return a user id")

    auth_user_uuid = uuid.UUID(auth_user_id_str)

    admin_user = await db.scalar(select(User).where(User.auth_user_id == auth_user_uuid))
    if admin_user is not None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a customer account. Use the admin login page.")

    customer = await db.scalar(select(Customer).where(Customer.auth_user_id == auth_user_uuid))
    if customer is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No customer account found for this email")

    access_token = session.get("access_token")
    if not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Login succeeded but no active session was returned. Your account may require email confirmation.",
        )

    return CustomerAuthResponse(
        access_token=access_token,
        refresh_token=session.get("refresh_token"),
        expires_in=session.get("expires_in"),
        customer=build_customer_me_response(customer),
    )


@router.get("/customer/me", response_model=CustomerMeResponse)
async def read_current_customer(customer: Customer = Depends(get_current_customer)) -> CustomerMeResponse:
    """Return the currently authenticated customer's profile."""
    return build_customer_me_response(customer)
