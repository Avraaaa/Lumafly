"""Celery application configuration for background tasks.

Used for long-running operations such as scrape jobs, bulk CSV imports,
embedding generation, and scheduled report generation.
"""

from __future__ import annotations

import os

from celery import Celery

# Redis URL for broker and result backend (defaults to local Redis)
REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")

celery_app = Celery(
    "cloudcamp",
    broker=REDIS_URL,
    backend=REDIS_URL,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="Asia/Dhaka",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    beat_schedule={
        "scrape-competitors-every-72-hours": {
            "task": "backend.services.scraper.tasks.run_scheduled_scrapes",
            "schedule": 72 * 60 * 60,
        },
    },
)

# Auto-discover tasks in service modules
celery_app.autodiscover_tasks(
    [
        "backend.services.scraper",
        "backend.services.products",
        "backend.services.notifications",
        "backend.rag",
    ]
)
