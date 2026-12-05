import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

type ApiPost = { type?: string; id?: string; text?: string; created_at?: string; created_timestamp?: number; likes?: number; reposts?: number; replies?: number; views?: number; url?: string };
type ApiProfile = { protected?: boolean; name?: string; screen_name?: string; avatar_url?: string | null; banner_url?: string | null; description?: string; followers?: number; following?: number; statuses?: number };

const API = "https://api.fxtwitter.com/2";
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

async function fetchJson(url: string) {
  const response = await fetch(url, { headers: { "Accept": "application/json", "User-Agent": "XWrapped/0.1 (+https://github.com/Audaa-Cyber/TactIQ)" }, cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(response.status === 404 ? "That profile or timeline wasn't found, or it may be private." : `The public data provider returned ${response.status}.`);
  return response.json();
}

export async function GET(request: NextRequest) {
  const handle = (request.nextUrl.searchParams.get("handle") || "").replace(/^@/, "");
  const year = Number(request.nextUrl.searchParams.get("year"));
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return NextResponse.json({ error: "Enter a valid X username." }, { status: 400 });
  if (!Number.isInteger(year) || year < 2006 || year > new Date().getFullYear()) return NextResponse.json({ error: "Choose a valid year." }, { status: 400 });

  try {
    const profileData = await fetchJson(`${API}/profile/${encodeURIComponent(handle)}`);
    const profile: ApiProfile = profileData.user;
    if (!profile?.screen_name) throw new Error("We couldn't find that public X profile.");
    if (profile.protected) throw new Error("This account is private. Only public profiles are supported.");

    const scraperUrl = process.env.SCRAPER_SERVICE_URL;
    const scraperToken = process.env.SCRAPER_SERVICE_TOKEN;
    if (scraperUrl && scraperToken) {
      const providers = [
        { name: "scweet", path: "timeline" },
        { name: "twscrape", path: "timeline-twscrape" },
      ];
      for (const provider of providers) {
        const endpoint = new URL(`/${provider.path}/${encodeURIComponent(handle)}`, scraperUrl);
        endpoint.searchParams.set("year", String(year));
        endpoint.searchParams.set("limit", "2000");
        try {
          const response = await fetch(endpoint, {
            headers: { Accept: "application/json", Authorization: `Bearer ${scraperToken}` },
            cache: "no-store",
            signal: AbortSignal.timeout(18000),
          });
          if (!response.ok) continue;
          const data = await response.json();
          const providerPosts: ApiPost[] = Array.isArray(data.posts) ? data.posts : [];
          if (!providerPosts.length) continue;
          const unique = new Map<string, ApiPost>();
          for (const post of providerPosts) if (post.id) unique.set(post.id, post);
          const ordered = [...unique.values()].sort((a,b)=>(b.created_timestamp||Date.parse(b.created_at||""))-(a.created_timestamp||Date.parse(a.created_at||"")));
          return NextResponse.json({
            profile, year, posts: ordered,
            coverage: { ...(data.coverage || {}), provider: provider.name, note: data.coverage?.note || `Collected using ${provider.name}. Historical completeness is not guaranteed.` }
          }, { headers: { "Cache-Control": "no-store" } });
        } catch {
          // Continue to the next configured provider.
        }
      }
    }

    const start = Math.floor(Date.UTC(year, 0, 1) / 1000);
    const end = Math.floor(Date.UTC(year + 1, 0, 1) / 1000);
    const posts = new Map<string, ApiPost>();
    let cursor = "";
    let pages = 0;
    let reachedYearStart = false;

    while (pages < MAX_PAGES) {
      const params = new URLSearchParams({ count: String(PAGE_SIZE), with_replies: "1" });
      if (cursor) params.set("cursor", cursor);
      const data = await fetchJson(`${API}/profile/${encodeURIComponent(handle)}/statuses?${params.toString()}`);
      const results: ApiPost[] = Array.isArray(data.results) ? data.results : [];
      pages += 1;
      if (!results.length) break;
      for (const post of results) {
        const timestamp = post.created_timestamp || (post.created_at ? Math.floor(new Date(post.created_at).getTime()/1000) : 0);
        if (timestamp >= start && timestamp < end && post.id) posts.set(post.id, post);
        if (timestamp > 0 && timestamp < start) reachedYearStart = true;
      }
      if (reachedYearStart) break;
      const next = data.cursor?.bottom;
      if (!next || next === cursor) break;
      cursor = next;
    }

    const ordered = [...posts.values()].sort((a,b)=>(b.created_timestamp||Date.parse(b.created_at||""))-(a.created_timestamp||Date.parse(a.created_at||"")));
    return NextResponse.json({
      profile,
      year,
      posts: ordered,
      coverage: {
        pages,
        complete: reachedYearStart,
        note: reachedYearStart ? `We reached the beginning of ${year} in the available public timeline.` : `Collected ${ordered.length} matching posts across ${pages} pages. The provider's accessible history limit may prevent full-year coverage.`
      }
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve this account right now.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}