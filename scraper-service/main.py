import os
import re
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from Scweet import Scweet

app = FastAPI(title="Yearbook Scraper Service", version="0.1.0")

def require_service_token(authorization: str | None):
    expected = os.getenv("SCRAPER_SERVICE_TOKEN", "")
    if not expected:
        raise HTTPException(status_code=503, detail="Scraper service is not configured.")
    if authorization != f"Bearer {expected}":
        raise HTTPException(status_code=401, detail="Unauthorized.")

@app.get("/health")
def health():
    return {"ok": True, "provider": "scweet", "configured": bool(os.getenv("SCWEET_AUTH_TOKEN"))}

def value(row: dict[str, Any], *keys: str, default=None):
    for key in keys:
        if key in row and row[key] is not None:
            return row[key]
    return default

def normalize(row: dict[str, Any]):
    created = value(row, "created_at", "date", "createdAt", "timestamp")
    if isinstance(created, (int, float)):
        timestamp = int(created)
        created_at = datetime.fromtimestamp(timestamp, timezone.utc).isoformat()
    elif created:
        try:
            parsed = datetime.fromisoformat(str(created).replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            timestamp = int(parsed.timestamp())
            created_at = parsed.astimezone(timezone.utc).isoformat()
        except Exception:
            timestamp, created_at = 0, str(created)
    else:
        timestamp, created_at = 0, ""
    post_id = str(value(row, "id", "tweet_id", "id_str", default=""))
    return {
        "id": post_id,
        "text": str(value(row, "text", "full_text", "content", default="")),
        "created_at": created_at,
        "created_timestamp": timestamp,
        "likes": int(value(row, "likes", "favorite_count", "like_count", default=0) or 0),
        "reposts": int(value(row, "retweets", "reposts", "retweet_count", default=0) or 0),
        "replies": int(value(row, "replies", "reply_count", default=0) or 0),
        "views": value(row, "views", "view_count"),
        "url": value(row, "url", "tweet_url"),
        "source": "scweet",
    }

def collect(handle: str, year: int, limit: int):
    token = os.getenv("SCWEET_AUTH_TOKEN", "")
    if not token:
        raise HTTPException(status_code=503, detail="Scweet is not configured. Set SCWEET_AUTH_TOKEN.")
    scraper = Scweet(auth_token=token)
    # Scweet reads public profile timelines. The limit is deliberately bounded.
    rows = scraper.get_profile_tweets([handle], limit=limit, include_replies=True)
    if hasattr(rows, "to_dict"):
        rows = rows.to_dict(orient="records")
    if not isinstance(rows, list):
        rows = list(rows or [])
    start = int(datetime(year, 1, 1, tzinfo=timezone.utc).timestamp())
    end = int(datetime(year + 1, 1, 1, tzinfo=timezone.utc).timestamp())
    posts = [post for post in (normalize(dict(row)) for row in rows if isinstance(row, dict)) if post["id"] and start <= post["created_timestamp"] < end]
    posts.sort(key=lambda item: item["created_timestamp"], reverse=True)
    return {"provider": "scweet", "posts": posts, "coverage": {"complete": False, "pages": None, "note": "Scweet returned matching posts from its accessible public timeline. Completeness is not guaranteed; compare with an X archive for a full personal history."}}

@app.get("/timeline/{handle}")
async def timeline(
    handle: str,
    year: int = Query(..., ge=2006, le=2100),
    limit: int = Query(2000, ge=1, le=5000),
    authorization: str | None = Header(default=None),
):
    require_service_token(authorization)
    if not re.fullmatch(r"[A-Za-z0-9_]{1,15}", handle):
        raise HTTPException(status_code=400, detail="Invalid X handle.")
    try:
        return await run_in_threadpool(collect, handle, year, limit)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Scweet collection failed: {type(exc).__name__}") from exc
