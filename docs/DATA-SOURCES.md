# Yearbook data sources

Yearbook keeps end users anonymous. No visitor is asked to sign in to X, paste cookies, or create an account.

## Integrated sources

### FxEmbed / FxTwitter (default, no X login)

- Open-source project: https://github.com/FxEmbed/FxEmbed
- Public API docs: https://docs.fxembed.com/api/introduction/
- Used directly by the Next.js API route for public profile metadata and timeline collection.
- No user account, cookie, or API key is requested from visitors.
- Timeline depth and historical availability depend on the upstream public endpoint.

### Scweet (optional self-hosted deep-collection adapter)

- Open-source project: https://github.com/Altimis/Scweet
- MIT licensed; current project exposes profile timelines, replies, tweet metrics including views, and date/search capabilities.
- Added as an isolated FastAPI service in `scraper-service/`.
- Requires an operator-managed, dedicated X session token in the scraper service environment. This is never entered by or sent to visitors.
- Scweet relies on undocumented X web endpoints and cookies can expire. X may rate-limit or lock accounts. Do not use a personal account.
- Keep this service private and protect it with `SCRAPER_SERVICE_TOKEN`.

## Reviewed but not enabled

### twscrape

https://github.com/vladkens/twscrape

Useful Python scraper with account-pool management and timeline/search methods. It requires authenticated X accounts. It is not wired into the public app because adding another session-based scraper increases credential and account-risk surface. Can be added as a second isolated worker after Scweet is tested.

### tweetkit-x

https://github.com/nsozturk/tweetkit-x

A session-cookie-based personal X client. Its own documentation explicitly warns that automating a logged-in X web session is against X's Terms and can lead to rate limits, locks, or suspension. Not integrated into Yearbook's public multi-user collection pipeline.

## Completeness and metrics

No third-party scraper can promise every historical post for every public account. Deleted, protected, withheld, and inaccessible posts remain unavailable. Current visible likes/reposts/replies/views are not historical snapshots.

For a user's own complete archive, support importing the official X archive ZIP locally. X says its archive includes a machine-readable snapshot of account data and posts from the start of the account: https://help.x.com/en/managing-your-account/how-to-download-your-x-archive
