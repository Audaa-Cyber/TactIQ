# Yearbook optional scraper service

This service is optional. The main Next.js app works without it using the public FxEmbed API. When configured, Yearbook merges and deduplicates results from each available provider.

## Run locally

```bash
cd scraper-service
python -m venv .venv
# activate the environment, then:
pip install -r requirements.txt
cp .env.example .env
# export the two environment variables from .env in your shell
uvicorn main:app --reload --port 8080
```

Set a strong random `SCRAPER_SERVICE_TOKEN` and a dedicated X account's `SCWEET_AUTH_TOKEN`. Never commit real credentials. Do not use a personal X account.

## Connect to Next.js

Set these server-only environment variables in the Next.js deployment:

- `SCRAPER_SERVICE_URL=https://your-private-scraper-service`
- `SCRAPER_SERVICE_TOKEN=the-same-long-random-secret`

The browser never receives either secret. If the service is not configured, Yearbook continues using FxEmbed.

## Endpoint

`GET /timeline/{handle}?year=2026&limit=2000`

Requires `Authorization: Bearer <SCRAPER_SERVICE_TOKEN>`.

## Optional twscrape fallback

The service also exposes `GET /timeline-twscrape/{handle}?year=2026&limit=2000`.

Configure `TWSCRAPE_COOKIES_JSON` as a server-only JSON array of objects with a stable `label` and a cookie string containing both `auth_token` and `ct0`. Set `TWSCRAPE_DB` to a persistent writable database path (for example, `/data/twscrape.db`). Never commit real cookies or mount this endpoint publicly. Use dedicated accounts only, and understand that X may rate-limit, lock, or suspend them. This is an optional fallback, not a way to bypass X access controls or rate limits.
