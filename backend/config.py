from pydantic_settings import BaseSettings
from functools import lru_cache
from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parent


class Settings(BaseSettings):
    database_url: str
    secret_key: str = "changeme"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 30

    gemini_api_key: str = ""
    ollama_base_url: str = "http://localhost:11434"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"

    redis_url: str = "redis://localhost:6379/0"

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""

    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:3001"]

    shop_id: str = ""  # UUID of the single demo shop; mirrors NEXT_PUBLIC_SHOP_ID

    embedding_dimension: int = 384  # all-MiniLM-L6-v2 output dim (was 256 for Gemini)
    rag_top_k: int = 10
    rag_rate_limit: int = 20

    web_push_vapid_public_key: str = ""
    web_push_vapid_private_key: str = ""
    web_push_subject: str = ""

    # Resend email provider (active email channel)
    # Set RESEND_API_KEY in your .env to enable email delivery.
    # Get your key from https://resend.com/api-keys
    resend_api_key: str = ""
    resend_from_email: str = "onboarding@resend.dev"
    resend_from_name: str = "CloudCamp"

    # Legacy SMTP settings — kept for reference, no longer used by the active
    # email provider. Remove once Resend is confirmed working in production.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_from_name: str = "CloudCamp"
    smtp_use_tls: bool = True

    # Gemini model lists — commented out while using sentence-transformers locally.
    # generation_models: list[str] = [
    #     "gemini-2.5-flash-lite-preview",
    #     "gemini-2.5-flash-lite",
    #     "gemini-2.0-flash",
    #     "gemini-1.5-flash",
    #     "gemini-2.5-flash",
    #     "gemini-2.0-flash-lite",
    # ]
    # embedding_models: list[str] = [
    #     "gemini-embedding-exp-03-07",
    #     "text-embedding-004",
    # ]

    hf_token: str = ""

    model_config = {"env_file": BACKEND_DIR / ".env", "env_file_encoding": "utf-8", "extra": "ignore"}


@lru_cache
def get_settings() -> Settings:
    return Settings()
