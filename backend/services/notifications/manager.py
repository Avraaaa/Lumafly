"""In-process WebSocket connection manager.

Tracks active WebSocket connections per user_id so that any part of the
backend can call `notify_user(user_id, payload)` to push a real-time message.
This works correctly for single-process deployments (development + Railway).
Multi-process deployments would need a Redis pub/sub layer instead.
"""
from __future__ import annotations

import logging
from collections import defaultdict
from uuid import UUID

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class _ConnectionManager:
    def __init__(self) -> None:
        self._connections: dict[str, list[WebSocket]] = defaultdict(list)

    async def connect(self, user_id: str, ws: WebSocket) -> None:
        await ws.accept()
        self._connections[user_id].append(ws)
        logger.debug("WS connected for user %s (total=%d)", user_id, len(self._connections[user_id]))

    def disconnect(self, user_id: str, ws: WebSocket) -> None:
        connections = self._connections.get(user_id, [])
        if ws in connections:
            connections.remove(ws)
        logger.debug("WS disconnected for user %s (remaining=%d)", user_id, len(connections))

    async def send_to_user(self, user_id: str, payload: dict) -> None:
        dead: list[WebSocket] = []
        for ws in list(self._connections.get(user_id, [])):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(user_id, ws)


manager = _ConnectionManager()


async def notify_user(user_id: UUID | str, payload: dict) -> None:
    """Push a JSON payload to all active WebSocket connections for a user."""
    await manager.send_to_user(str(user_id), payload)
