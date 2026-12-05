import os
import re
import json
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from Scweet import Scweet
from twscrape import API

app = FastAPI(title="Yearbook Scraper Service", version="0.1.0")

def require_service_token(authorization: str | None):
    expected = os.getenv("SCRAPER_SERVICE_TOKEN", "")
    if not expected:
        raise HTTPException(status_code=503, detail="Scraper service is not configured.")
    if authorization != f"Bearer {expected}":
        raise HTTPException(status_code=401, detail="Unauthorized.")

@app.get("/health")
def health():
    return {"ok": True, "providers": {"scweet": bool(os.getenv("SCWEET_AUTH_TOKEN")), "twscrape": bool(os.getenv("TWSCRAPE_COOKIES_JSON"))}}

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


def tweet_value(tweet, *names, default=None):
    for name in names:
        value = getattr(tweet, name, None)
        if value is not None:
            return value
    return default

async def collect_twscrape(handle: str, year: int, limit: int):
    raw_accounts = os.getenv("TWSCRAPE_COOKIES_JSON", "")
    if not raw_accounts:
        raise HTTPException(status_code=503, detail="twscrape is not configured.")
    try:
        accounts = json.loads(raw_accounts)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=503, detail="TWSCRAPE_COOKIES_JSON must be valid JSON.") from exc
    if not isinstance(accounts, list) or not accounts:
        raise HTTPException(status_code=503, detail="No twscrape cookie accounts are configured.")

    api = API(os.getenv("TWSCRAPE_DB", "/data/twscrape.db"))
    for index, item in enumerate(accounts):
        if not isinstance(item, dict) or not item.get("cookies"):
            continue
        label = str(item.get("label") or f"yearbook-worker-{index + 1}")
        await api.pool.add_account_cookies(label, str(item["cookies"]))

    user = await api.user_by_login(handle)
    start = datetime(year, 1, 1, tzinfo=timezone.utc)
    end = datetime(year + 1, 1, 1, tzinfo=timezone.utc)
    posts = []
    async for tweet in api.user_tweets_and_replies(user.id, limit=limit):
        created = tweet_value(tweet, "date", "created_at")
        if not created:
            continue
        if isinstance(created, str):
            created = datetime.fromisoformat(created.replace("Z", "+00:00"))
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        created = created.astimezone(timezone.utc)
        if created < start:
            break
        if created >= end:
            continue
        post_id = str(tweet_value(tweet, "id", default=""))
        if not post_id:
            continue
        posts.append({
            "id": post_id,
            "text": str(tweet_value(tweet, "rawContent", "text", default="")),
            "created_at": created.isoformat(),
            "created_timestamp": int(created.timestamp()),
            "likes": int(tweet_value(tweet, "likeCount", "favorite_count", default=0) or 0),
            "reposts": int(tweet_value(tweet, "retweetCount", "retweet_count", default=0) or 0),
            "replies": int(tweet_value(tweet, "replyCount", "reply_count", default=0) or 0),
            "views": tweet_value(tweet, "viewCount", "view_count"),
            "url": tweet_value(tweet, "url"),
            "source": "twscrape",
        })
        if len(posts) >= limit:
            break
    posts.sort(key=lambda item: item["created_timestamp"], reverse=True)
    return {"provider": "twscrape", "posts": posts, "coverage": {"complete": False, "note": "Collected through twscrape's authenticated public timeline. Historical completeness is not guaranteed."}}

@app.get("/timeline-twscrape/{handle}")
async def timeline_twscrape(
    handle: str,
    year: int = Query(..., ge=2006, le=2100),
    limit: int = Query(2000, ge=1, le=5000),
    authorization: str | None = Header(default=None),
):
    require_service_token(authorization)
    if not re.fullmatch(r"[A-Za-z0-9_]{1,15}", handle):
        raise HTTPException(status_code=400, detail="Invalid X handle.")
    try:
        return await collect_twscrape(handle, year, limit)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"twscrape collection failed: {type(exc).__name__}") from exc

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
