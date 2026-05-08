"""Small manual WebSocket client for testing Phase 2 without the React frontend."""

from __future__ import annotations

import asyncio
import json

import websockets


WS_URL = "ws://127.0.0.1:8000/ws/can?scenario=dos&speed=20&limit=10"


async def main() -> None:
    async with websockets.connect(WS_URL) as websocket:
        async for message in websocket:
            event = json.loads(message)
            print(json.dumps(event, indent=2))
            if event.get("event") in {"stream_complete", "error"}:
                break


if __name__ == "__main__":
    asyncio.run(main())
