from __future__ import annotations

from abc import ABC, abstractmethod

from sqlalchemy.ext.asyncio import AsyncSession

from backend.services.notifications.schemas import ProviderSendRequest, ProviderSendResult


class NotificationProvider(ABC):
    channel: str
    provider_name: str

    @abstractmethod
    async def send(self, db: AsyncSession, request: ProviderSendRequest) -> ProviderSendResult:
        """Send or intentionally skip one delivery attempt."""
