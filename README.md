# Yearbook

A visual, no-login year-in-review for public X profiles.

A no-login, public-profile recap for X. Enter a handle, collect the public timeline pages exposed by FxEmbed, and calculate a year-in-review in the browser.

## Current status

Early MVP. Yearbook combines available public timeline providers and can merge an official X archive export supplied by the account owner. Public timeline results are always labeled as potentially partial.

## Stack

- Next.js 15 / React 19 / TypeScript
- FxEmbed public FxTwitter API
- No database, user accounts, or persistent storage
- Swipe, keyboard, and button navigation between recap stories
- Download individual story cards as 1080 × 1350 PNG files\n- Import the `tweets.js` file from an official X archive export locally; the file is processed in the browser and is not uploaded
- Responsive story layout with reduced-motion support
- GitHub Actions checks for linting and production builds

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Data source

- Profile: `GET https://api.fxtwitter.com/2/profile/{handle}`
- Timeline: `GET https://api.fxtwitter.com/2/profile/{handle}/statuses?count=100`
- Pagination: pass `cursor.bottom` as the next `cursor` parameter.

See the [FxEmbed API docs](https://docs.fxembed.com/api/introduction/).

## Known limitations

- Public timeline availability and pagination depth are controlled by the upstream provider and X.
- The FxEmbed collector stops after 20 pages (up to 2,000 returned items) or when it reaches the beginning of the selected year. Optional authenticated providers have their own access and result limits.
- Deleted, protected, withheld, or unavailable posts cannot be counted.
- Engagement totals are current visible counts, not historical snapshots from the moment each post was published.
- Follower growth and impressions cannot be reconstructed without historical snapshots or account-owner analytics.
- This project is independent and is not affiliated with X or FxEmbed.

## License

MIT


## Open-source collection integrations

- **FxEmbed / FxTwitter** is the default public, no-visitor-login source.
- **Scweet** is integrated as an optional self-hosted Python worker for deeper public timeline collection. It uses an operator-managed dedicated X session token, not visitor credentials. See [scraper service setup](scraper-service/README.md) and [data source notes](docs/DATA-SOURCES.md).
- **twscrape** is available as an optional authenticated fallback in the isolated worker.
- **tweetkit-x** is intentionally not integrated: its own documentation warns that automating a logged-in X session violates X's Terms and can put the account at risk.

Set `SCRAPER_SERVICE_URL` and `SCRAPER_SERVICE_TOKEN` on the Next.js server to enable Scweet. Leave them unset to use FxEmbed only. Never expose `SCWEET_AUTH_TOKEN` to the browser or commit it.


## Scraper fallback order

When the private scraper service is configured, Yearbook queries each configured provider and merges/deduplicates its returned posts with FxEmbed results:

1. **Scweet**: first authenticated timeline provider.
2. **twscrape**: second authenticated timeline provider if Scweet errors or returns no matching posts.
3. **FxEmbed / FxTwitter**: public no-login fallback if both authenticated providers fail or are unavailable.

The authenticated providers require operator-managed X sessions. Visitors never provide X credentials. The scraper service is optional; without it, Yearbook uses FxEmbed directly. Session-based scraping carries account and platform-policy risks and is not a way to evade rate limits. See `docs/DATA-SOURCES.md`.
