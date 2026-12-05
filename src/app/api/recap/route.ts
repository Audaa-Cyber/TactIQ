import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

type ApiPost = {
  type?: string; id?: string; text?: string; created_at?: string; created_timestamp?: number;
  likes?: number; reposts?: number; replies?: number; views?: number; url?: string; source?: string;
};
type ApiProfile = {
  protected?: boolean; name?: string; screen_name?: string; avatar_url?: string | null;
  banner_url?: string | null; description?: string; followers?: number; following?: number; statuses?: number;
};

const API = "https://api.fxtwitter.com/2";
const PAGE_SIZE = 100;
const MAX_PAGES = 20;
const MAX_POSTS = 5000;
const requestLog = new Map<string, number[]>();

function isRateLimited(ip: string) {
  const now = Date.now();
  const recent = (requestLog.get(ip) || []).filter(time => now - time < 60_000);
  if (recent.length >= 8) return true;
  recent.push(now);
  requestLog.set(ip, recent);
  if (requestLog.size > 2000) {
    for (const [key, times] of requestLog) if (!times.some(time => now - time < 60_000)) requestLog.delete(key);
  }
  return false;
}

async function fetchJson(url: string) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "Yearbook/1.0 (+https://github.com/Audaa-Cyber/TactIQ)" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(response.status === 404
    ? "That profile or timeline wasn't found, or it may be private."
    : `The public data provider returned ${response.status}.`);
  return response.json();
}

function postTime(post: ApiPost) {
  return post.created_timestamp || (post.created_at ? Math.floor(Date.parse(post.created_at) / 1000) : 0);
}

function normalizePosts(input: ApiPost[], year: number) {
  const start = Date.UTC(year, 0, 1) / 1000;
  const end = Date.UTC(year + 1, 0, 1) / 1000;
  const posts = new Map<string, ApiPost>();
  for (const raw of input) {
    const id = String(raw.id || "");
    const time = postTime(raw);
    if (!id || !time || time < start || time >= end) continue;
    posts.set(id, { ...posts.get(id), ...raw, id, created_timestamp: time });
  }
  return [...posts.values()].sort((a, b) => postTime(b) - postTime(a)).slice(0, MAX_POSTS);
}

async function collectFx(handle: string, year: number) {
  const start = Date.UTC(year, 0, 1) / 1000;
  const posts = new Map<string, ApiPost>();
  let cursor = "";
  let pages = 0;
  let reachedYearStart = false;
  while (pages < MAX_PAGES && posts.size < MAX_POSTS) {
    const params = new URLSearchParams({ count: String(PAGE_SIZE), with_replies: "1" });
    if (cursor) params.set("cursor", cursor);
    const data = await fetchJson(`${API}/profile/${encodeURIComponent(handle)}/statuses?${params}`);
    const results: ApiPost[] = Array.isArray(data.results) ? data.results : [];
    pages += 1;
    if (!results.length) break;
    for (const post of results) {
      const time = postTime(post);
      if (time >= start && post.id) posts.set(post.id, { ...post, source: "FxEmbed" });
      if (time > 0 && time < start) reachedYearStart = true;
    }
    if (reachedYearStart) break;
    const next = data.cursor?.bottom;
    if (!next || next === cursor) break;
    cursor = next;
  }
  return { posts: [...posts.values()], pages, complete: reachedYearStart };
}

async function collectWorker(handle: string, year: number, name: string, path: string, base: string, token: string) {
  const endpoint = new URL(`/${path}/${encodeURIComponent(handle)}`, base);
  endpoint.searchParams.set("year", String(year));
  endpoint.searchParams.set("limit", "5000");
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${name} returned ${response.status}`);
  const data = await response.json();
  return { name, posts: Array.isArray(data.posts) ? data.posts as ApiPost[] : [] };
}

export async function GET(request: NextRequest) {
  const handle = (request.nextUrl.searchParams.get("handle") || "").replace(/^@/, "");
  const year = Number(request.nextUrl.searchParams.get("year"));
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return NextResponse.json({ error: "Enter a valid X username." }, { status: 400 });
  if (!Number.isInteger(year) || year < 2006 || year > new Date().getFullYear()) return NextResponse.json({ error: "Choose a valid year." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (isRateLimited(ip)) return NextResponse.json({ error: "Too many requests. Please wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60" } });

  try {
    const profileData = await fetchJson(`${API}/profile/${encodeURIComponent(handle)}`);
    const profile: ApiProfile = profileData.user;
    if (!profile?.screen_name) throw new Error("We couldn't find that public X profile.");
    if (profile.protected) throw new Error("This account is private. Only public profiles are supported.");

    const allPosts: ApiPost[] = [];
    const sources: string[] = [];
    const workerErrors: string[] = [];
    const scraperUrl = process.env.SCRAPER_SERVICE_URL;
    const scraperToken = process.env.SCRAPER_SERVICE_TOKEN;

    if (scraperUrl && scraperToken) {
      for (const provider of [{ name: "Scweet", path: "timeline" }, { name: "twscrape", path: "timeline-twscrape" }]) {
        try {
          const result = await collectWorker(handle, year, provider.name, provider.path, scraperUrl, scraperToken);
          if (result.posts.length) {
            allPosts.push(...result.posts.map(post => ({ ...post, source: provider.name })));
            sources.push(provider.name);
          }
        } catch (error) {
          workerErrors.push(error instanceof Error ? error.message : `${provider.name} unavailable`);
        }
      }
    }

    let pages = 0;
    let reachedYearStart = false;
    try {
      const fx = await collectFx(handle, year);
      allPosts.push(...fx.posts);
      pages = fx.pages;
      reachedYearStart = fx.complete;
      if (fx.posts.length) sources.push("FxEmbed");
    } catch (error) {
      if (!allPosts.length) throw error;
      workerErrors.push("FxEmbed unavailable");
    }

    const posts = normalizePosts(allPosts, year);
    const provider = [...new Set(sources)].join(" + ") || "No provider returned posts";
    return NextResponse.json({
      profile, year, posts,
      coverage: {
        pages, complete: reachedYearStart, provider, sources: [...new Set(sources)], workerErrors,
        note: posts.length
          ? `Collected ${posts.length.toLocaleString()} matching posts from ${provider}. This is not a guaranteed complete archive.`
          : `No posts were returned for ${year}. The provider may not expose that far back.`,
      },
    }, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retrieve this account right now.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
