# X Wrapped

A no-login, public-profile recap for X. Enter a handle, collect the public timeline pages exposed by FxEmbed, and calculate a year-in-review in the browser.

## Current status

Early MVP. The UI and first collection pipeline are in place. Historical coverage depends on what the upstream provider makes available for a given account. The app explicitly labels partial results and does not claim that a sample is a complete archive.

## Stack

- Next.js 15 / React 19 / TypeScript
- FxEmbed public FxTwitter API
- No database, user accounts, or persistent storage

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
- The current collector stops after 20 pages (up to 2,000 returned items) or when it reaches the beginning of the selected year.
- Deleted, protected, withheld, or unavailable posts cannot be counted.
- Engagement totals are current visible counts, not historical snapshots from the moment each post was published.
- Follower growth and impressions cannot be reconstructed without historical snapshots or account-owner analytics.
- This project is independent and is not affiliated with X or FxEmbed.

## License

MIT
