"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type Post = { id: string; text: string; created_at: string; created_timestamp?: number; likes?: number; reposts?: number; replies?: number; views?: number; url?: string };
type Profile = { name: string; screen_name: string; avatar_url?: string | null; banner_url?: string | null; description?: string; followers?: number; following?: number; statuses?: number };
type Recap = { profile: Profile; posts: Post[]; year: number; coverage: { pages: number; complete: boolean; note: string; provider?: string; sources?: string[]; workerErrors?: string[] } };

const fmt = (n: number) => Intl.NumberFormat("en", { notation: n > 9999 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);
const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export default function Home() {
  const [handle, setHandle] = useState("");
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recap, setRecap] = useState<Recap | null>(null);
  const [storyIndex, setStoryIndex] = useState(0);
  const [touchStart, setTouchStart] = useState(-1);
  const [archivePosts, setArchivePosts] = useState<Post[]>([]);
  const [archiveName, setArchiveName] = useState("");
  const [archiveError, setArchiveError] = useState("");


  async function generate(e: FormEvent) {
    e.preventDefault();
    const clean = handle.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?x\.com\//i, "").split(/[/?#]/)[0];
    if (!/^[A-Za-z0-9_]{1,15}$/.test(clean)) { setError("Enter a valid X username."); return; }
    setBusy(true); setError(""); setRecap(null); setStoryIndex(0);
    try {
      const res = await fetch(`/api/recap?handle=${encodeURIComponent(clean)}&year=${year}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't retrieve this profile.");
      if (archivePosts.length) {
        const start = Date.UTC(year, 0, 1) / 1000;
        const end = Date.UTC(year + 1, 0, 1) / 1000;
        const archiveYear = archivePosts.filter(post => { const time = post.created_timestamp || Math.floor(Date.parse(post.created_at) / 1000); return time >= start && time < end; });
        const merged = new Map<string, Post>();
        [...data.posts, ...archiveYear].forEach(post => merged.set(post.id, { ...merged.get(post.id), ...post }));
        data.posts = [...merged.values()].sort((a,b)=>(b.created_timestamp || Date.parse(b.created_at))-(a.created_timestamp || Date.parse(a.created_at)));
        data.coverage = { ...data.coverage, complete: archiveYear.length > 0, provider: "X archive + " + (data.coverage.provider || "public timeline"), note: archiveYear.length ? "Your official X archive was merged with public timeline results. Archive coverage reflects the export you supplied." : "The selected archive contained no posts for this year, so only public timeline results are shown." };
      }
      setRecap(data);
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setBusy(false); }
  }

  async function importArchive(file?: File) {
    if (!file) return;
    setArchiveError("");
    try {
      const raw = await file.text();
      const jsonStart = raw.indexOf("[");
      if (jsonStart < 0) throw new Error("This file does not look like an X tweets.js or JSON export.");
      const parsed = JSON.parse(raw.slice(jsonStart));
      if (!Array.isArray(parsed)) throw new Error("The archive file must contain a tweet array.");
      const entries = parsed as Array<Record<string, unknown>>;
      const normalized: Post[] = entries.map(entry => {
        const nested = entry.tweet;
        const tweet = nested && typeof nested === "object" ? nested as Record<string, unknown> : entry;
        const createdValue = tweet.created_at ?? tweet.createdAt;
        const created = typeof createdValue === "string" ? createdValue : "";
        const timestamp = created ? Math.floor(Date.parse(created) / 1000) : 0;
        return {
          id: String(tweet.id_str || tweet.id || ""),
          text: String(tweet.full_text || tweet.text || ""),
          created_at: created,
          created_timestamp: timestamp,
          likes: Number(tweet.favorite_count || tweet.like_count || 0),
          reposts: Number(tweet.retweet_count || tweet.reposts_count || 0),
          replies: Number(tweet.reply_count || 0),
          views: Number(tweet.views || 0),
          url: tweet.id_str ? `https://x.com/i/status/${String(tweet.id_str)}` : undefined,
        };
      }).filter((post: Post) => post.id && typeof post.created_timestamp === "number" && post.created_timestamp > 0);
      if (!normalized.length) throw new Error("No usable posts were found in this archive file.");
      setArchivePosts(normalized);
      setArchiveName(file.name);
    } catch (error) {
      setArchivePosts([]);
      setArchiveName("");
      setArchiveError(error instanceof Error ? error.message : "Could not read this archive file.");
    }
  }

  const stats = useMemo(() => {
    if (!recap) return null;
    const posts = recap.posts;
    const total = (key: "likes" | "reposts" | "replies") => posts.reduce((sum, p) => sum + (p[key] || 0), 0);
    const months = monthNames.map((name, i) => ({ name, count: posts.filter(p => { const d = new Date(p.created_at); return d.getUTCMonth() === i && d.getUTCFullYear() === recap.year; }).length }));
    const best = [...posts].sort((a,b) => (b.likes || 0) - (a.likes || 0))[0];
    const active = [...months].sort((a,b) => b.count-a.count)[0];
    const dayCounts = new Map<string, number>();
    posts.forEach(post => { const key = new Date(post.created_at).toISOString().slice(0,10); dayCounts.set(key, (dayCounts.get(key)||0)+1); });
    const busiest = [...dayCounts.entries()].sort((a,b)=>b[1]-a[1])[0];
    const days = [...new Set(posts.map(post => new Date(post.created_at).toISOString().slice(0,10)))].sort();
    let longestStreak = 0, streak = 0, previous = "";
    days.forEach(day => { const current = new Date(day+"T00:00:00Z").getTime(); const prior = previous ? new Date(previous+"T00:00:00Z").getTime() : 0; streak = previous && current-prior===86400000 ? streak+1 : 1; longestStreak = Math.max(longestStreak,streak); previous=day; });
    const words = new Map<string, number>();
    const stop = new Set(["the","and","for","you","that","this","with","are","was","but","have","from","your","just","not","what","when","how","its","it's","they","their","our","all","can","will","about","into","out","one","who","get","got","like","more","than","been","being","http","https","t","co"]);
    posts.forEach(p => (p.text.toLowerCase().match(/[a-z][a-z0-9_]{3,}/g) || []).forEach(w => { if (!stop.has(w)) words.set(w, (words.get(w)||0)+1); }));
    const topWords = [...words.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5);
    const hashtagCounts = new Map<string, number>();
    posts.forEach(post => (post.text.match(/#[\p{L}\p{N}_]+/gu) || []).forEach(tag => { const key = tag.toLowerCase(); hashtagCounts.set(key, (hashtagCounts.get(key)||0)+1); }));
    const topHashtags = [...hashtagCounts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5);
    const views = posts.reduce((sum, post) => sum + (post.views || 0), 0);
    return { count: posts.length, busiest, longestStreak, likes: total("likes"), reposts: total("reposts"), replies: total("replies"), views, topHashtags, months, best, active, topWords, avg: posts.length ? Math.round((total("likes")+total("reposts")+total("replies"))/posts.length) : 0 };
  }, [recap]);

  const stories = useMemo(() => {
    if (!stats || !recap) return [];
    const bestText = stats.best?.text || "Your posts made the year.";
    return [
      { eyebrow: "YOUR YEAR IN POSTS", value: fmt(stats.count), title: "You had a lot to say.", detail: `${fmt(stats.count)} posts collected from @${recap.profile.screen_name} in ${year}.` },
      { eyebrow: "THE LOVE CAME BACK", value: fmt(stats.likes), title: "People showed some love.", detail: "Likes on collected public posts. Counts reflect what is visible now." },
      { eyebrow: "CONSISTENCY LOOKS GOOD", value: String(stats.longestStreak), title: "Days in a row.", detail: "Your longest posting streak, based on consecutive days with at least one collected post." },
      { eyebrow: "THE BUSIEST DAY", value: stats.busiest ? new Date(stats.busiest[0]+"T12:00:00").toLocaleDateString("en",{day:"numeric",month:"short"}) : "—", title: stats.busiest ? `${stats.busiest[1]} posts. One day.` : "A quiet one.", detail: "Your most active posting day in the collected timeline." },
      { eyebrow: "THE POST THAT TRAVELLED", value: stats.best ? fmt(stats.best.likes || 0) : "—", title: "Your most-liked post.", detail: bestText.slice(0,150) }
    ];
  }, [stats, recap, year]);

  useEffect(() => {
    if (!recap) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") setStoryIndex(index => Math.min(stories.length - 1, index + 1));
      if (event.key === "ArrowLeft") setStoryIndex(index => Math.max(0, index - 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [recap, stories.length]);

  async function downloadStory() {
    const story = stories[storyIndex];
    if (!story || !recap) return;
    const escape = (value: string) => value.replace(/[&<>"]/g, char => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[char] || char));
    const wrap = (value: string, max: number) => {
      const words=value.split(/\s+/); const lines:string[]=[]; let line="";
      words.forEach(word=>{if((line+" "+word).trim().length>max&&line){lines.push(line);line=word;}else line=(line+" "+word).trim();});
      if(line)lines.push(line); return lines.slice(0,4);
    };
    const titleLines=wrap(story.title,25), detailLines=wrap(story.detail,48);
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#2945f5"/><g opacity=".42" fill="#9eaeff">${Array.from({length:12},(_,i)=>`<rect x="940" y="890" width="18" height="280" rx="9" transform="rotate(${i*15-82} 950 1170)"/>`).join("")}</g><circle cx="120" cy="120" r="42" fill="none" stroke="#b9c5ff" stroke-width="3"/><text x="120" y="132" fill="#fff" font-family="Arial,sans-serif" font-size="36" font-weight="700" text-anchor="middle">x</text><text x="80" y="270" fill="#d4dcff" font-family="Arial,sans-serif" font-size="25" font-weight="700" letter-spacing="8">${escape(story.eyebrow)}</text><text x="65" y="610" fill="#fff" font-family="Arial,sans-serif" font-size="${String(story.value).length>8?150:220}" font-weight="900" letter-spacing="-10">${escape(story.value)}</text><text x="80" y="730" fill="#fff" font-family="Arial,sans-serif" font-size="62" font-weight="800">${titleLines.map((line,i)=>`<tspan x="80" dy="${i===0?0:72}">${escape(line)}</tspan>`).join("")}</text><rect x="55" y="900" width="970" height="300" rx="42" fill="#fff"/><text x="100" y="980" fill="#666" font-family="Arial,sans-serif" font-size="22" font-weight="700" letter-spacing="6">A LITTLE CONTEXT</text><text x="100" y="1050" fill="#171717" font-family="Arial,sans-serif" font-size="31" font-weight="500">${detailLines.map((line,i)=>`<tspan x="100" dy="${i===0?0:44}">${escape(line)}</tspan>`).join("")}</text><text x="80" y="1290" fill="#d4dcff" font-family="Arial,sans-serif" font-size="20" letter-spacing="4">YEARBOOK · @${escape(recap.profile.screen_name)} · ${year}</text><text x="1000" y="1290" fill="#fff" font-family="Arial,sans-serif" font-size="20" text-anchor="end">${storyIndex+1} / ${stories.length}</text></svg>`;
    const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml;charset=utf-8"}));
    const image=new Image();
    image.onload=()=>{const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=1350;const ctx=canvas.getContext("2d");if(!ctx){URL.revokeObjectURL(url);return;}ctx.drawImage(image,0,0);canvas.toBlob(file=>{if(!file){URL.revokeObjectURL(url);return;}const fileUrl=URL.createObjectURL(file);const a=document.createElement("a");a.href=fileUrl;a.download=`yearbook-${recap.profile.screen_name}-${year}-${storyIndex+1}.png`;a.click();URL.revokeObjectURL(fileUrl);URL.revokeObjectURL(url);},"image/png");};
    image.onerror=()=>URL.revokeObjectURL(url); image.src=url;
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-symbol">x</span><span>yearbook</span></a>
        <span className="top-caption">A LITTLE LOOK BACK AT YOUR YEAR</span>
        <a className="source-link" href="https://github.com/Audaa-Cyber/TactIQ" target="_blank" rel="noreferrer">THE PROJECT ↗</a>
      </header>

      {!recap ? <section className="cover-card">
        <div className="cover-copy">
          <div className="overline"><span className="tiny-star">✳</span> YOUR YEAR ON X, COLLECTED</div>
          <h1>Every post<br/>has a <i>story.</i></h1>
          <p className="cover-description">The little things you said, the things that took off, and the moments that made your year yours.</p>
          <form className="lookup" onSubmit={generate}>
            <label htmlFor="handle">YOUR X USERNAME</label>
            <div className="lookup-row">
              <span className="input-at">@</span>
              <input id="handle" value={handle} onChange={e=>setHandle(e.target.value)} placeholder="yourusername" aria-label="X username" disabled={busy}/>
              <select value={year} onChange={e=>setYear(Number(e.target.value))} aria-label="Recap year">{Array.from({length:currentYear-2006+1},(_,i)=>currentYear-i).map(y=><option value={y} key={y}>{y}</option>)}</select>
            </div>
            <label className="archive-import"> <span>OPTIONAL: IMPORT YOUR X ARCHIVE</span><input type="file" accept=".js,.json,application/json,text/javascript" onChange={event=>importArchive(event.target.files?.[0])} disabled={busy}/><small>{archiveName ? `Loaded ${archiveName} · ${archivePosts.length.toLocaleString()} posts` : "Choose tweets.js from your official X data export."}</small></label>{archiveError && <p className="error">{archiveError}</p>}
            <button className="create-button" disabled={busy}>{busy ? <><span className="spinner"/> GATHERING YOUR POSTS</> : <>MAKE MY YEARBOOK <span>↗</span></>}</button>
          </form>
          {error && <p className="error">{error}</p>}
          <div className="privacy-note"><span>✦</span> No login needed. Just your public posts.</div>
        </div>
        <div className="art-panel" aria-hidden="true">
          <div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/>
          <div className="art-sun"/>
          <div className="art-ribbon ribbon-back"/>
          <div className="art-ribbon ribbon-front"/>
          <div className="art-flower"><span/><span/><span/><span/><span/><b/></div>
          <div className="art-sticker sticker-top">A YEAR<br/>WELL SAID</div>
          <div className="art-sticker sticker-bottom">VOL. 2026 <span>✳</span></div>
          <div className="art-caption">THE THINGS<br/>YOU PUT OUT<br/>INTO THE WORLD.</div>
        </div>
        <div className="card-foot"><span>MADE OF MOMENTS, BIG & SMALL</span><span>EST. 2026&nbsp; · &nbsp;01</span></div>
      </section> : <section className="recap-card">
        <div className="recap-toolbar"><button onClick={()=>{setRecap(null);setStoryIndex(0);}}>← START OVER</button><span>YOUR YEARBOOK · {year}</span><button onClick={()=>window.print()}>SAVE RECAP ↗</button></div>
        <section className="story-deck" aria-label="Shareable recap stories">
          <div className="story-topline"><span>YOUR YEAR, IN LITTLE CHAPTERS</span><span>{String(storyIndex+1).padStart(2,"0")} / {String(stories.length).padStart(2,"0")}</span></div>
          <div className="story-progress" aria-hidden="true">{stories.map((story,i)=><span key={story.eyebrow} className={i<=storyIndex?"filled":""}/>)}</div>
          <div className="story-card" key={storyIndex} onTouchStart={event=>setTouchStart(event.touches[0].clientX)} onTouchEnd={event=>{if(touchStart<0)return;const delta=event.changedTouches[0].clientX-touchStart;if(Math.abs(delta)>45)setStoryIndex(index=>Math.max(0,Math.min(stories.length-1,index+(delta<0?1:-1))));setTouchStart(-1);}}>
            <div className="story-decoration story-decoration-a">✳</div><div className="story-decoration story-decoration-b">✳</div>
            <span className="story-eyebrow">{stories[storyIndex]?.eyebrow}</span>
            <strong className="story-value">{stories[storyIndex]?.value}</strong>
            <h2>{stories[storyIndex]?.title}</h2><p>{stories[storyIndex]?.detail}</p>
            <span className="story-brand">YEARBOOK · @{recap.profile.screen_name} · {year}</span>
          </div>
          <div className="story-controls">
            <button onClick={()=>setStoryIndex(i=>Math.max(0,i-1))} disabled={storyIndex===0}>← PREVIOUS</button>
            <div className="story-dots">{stories.map((s,i)=><button key={s.eyebrow} aria-label={`Go to story ${i+1}`} className={i===storyIndex?"active":""} onClick={()=>setStoryIndex(i)}/>)}</div>
            <button onClick={()=>setStoryIndex(i=>Math.min(stories.length-1,i+1))} disabled={storyIndex===stories.length-1}>NEXT →</button>
          </div>
          <button className="story-download" onClick={downloadStory}>↓ DOWNLOAD THIS STORY AS PNG</button>
        </section>
        <div className="recap-profile">
          <img src={recap.profile.avatar_url || ""} alt=""/>
          <div><strong>{recap.profile.name}</strong><span>@{recap.profile.screen_name}</span></div>
          <b>{year}</b>
        </div>
        <div className="recap-title"><span className="overline">A YEAR IN REVIEW</span><h1>Look what<br/>you <i>put out there.</i></h1><p>{recap.coverage.note}</p></div>
        <section className="streak-feature">
          <div className="streak-rays" aria-hidden="true">{Array.from({length:12},(_,i)=><i key={i} style={{"--ray":i} as React.CSSProperties}/>)}</div>
          <span className="streak-label">LONGEST STREAK</span>
          <strong className="streak-number">{stats!.longestStreak}</strong>
          <h2>days in a row.</h2>
          <article className="busiest-day">
            <span>BUSIEST DAY</span>
            <strong>{stats!.busiest ? new Date(stats!.busiest[0]+"T12:00:00").toLocaleDateString("en",{day:"numeric",month:"long"}) : "No posts yet"}</strong>
            <p>{stats!.busiest ? `${stats!.busiest[1]} posts in one day. What was going on? 👀` : "Your posting moments will show up here."}</p>
          </article>
          <span className="streak-confetti confetti-one">✳</span><span className="streak-confetti confetti-two">✳</span>
        </section>
        <div className="numbers-grid">
          <article className="number-feature"><span>POSTS PUBLISHED</span><strong>{fmt(stats!.count)}</strong><small>little pieces of you, out in the world</small></article>
          <article><span>LIKES RECEIVED</span><strong>{fmt(stats!.likes)}</strong><small>on collected posts</small></article>
          <article><span>REPOSTS</span><strong>{fmt(stats!.reposts)}</strong><small>on collected posts</small></article>
          <article><span>REPLIES</span><strong>{fmt(stats!.replies)}</strong><small>on collected posts</small></article>
          <article><span>VIEWS REPORTED</span><strong>{fmt(stats!.views)}</strong><small>only where the source exposes them</small></article>
          <article><span>AVG. ENGAGEMENT</span><strong>{fmt(stats!.avg)}</strong><small>interactions per post</small></article>
        </div>
        <div className="recap-insights">
          <article className="insight-card activity-card"><span className="section-index">01 / YOUR RHYTHM</span><h2>{stats!.count ? <>You came alive<br/>in <i>{stats!.active.name}.</i></> : <>Your year is<br/><i>still unwritten.</i></>}</h2><div className="month-bars">{stats!.months.map(m=><div key={m.name}><span className="month-bar" style={{height:`${Math.max(4,(m.count/Math.max(1,...stats!.months.map(x=>x.count)))*100)}%`}}/><small>{m.name}</small></div>)}</div></article>
          <article className="insight-card words-card"><span className="section-index">02 / YOUR VOCABULARY</span><h2>Your words,<br/><i>on repeat.</i></h2><div className="word-cloud">{stats!.topWords.length ? stats!.topWords.map(([w,n],i)=><span className={i===0?"word-main":""} key={w}>{w}<sup>{n}</sup></span>) : <p>Not enough text to find a pattern yet.</p>}</div><div className="hashtag-cloud"><span>MOST USED TAGS</span>{stats!.topHashtags.length ? stats!.topHashtags.map(([tag,n])=><b key={tag}>{tag} <small>{n}</small></b>) : <small>No recurring hashtags found.</small>}</div></article>
        </div>
        {stats!.best && <article className="top-post"><span className="section-index">03 / THE ONE THAT TRAVELLED</span><h2>{stats!.best.text}</h2><div className="post-stats"><span>♥ {fmt(stats!.best.likes||0)}</span><span>↻ {fmt(stats!.best.reposts||0)}</span><span>{new Date(stats!.best.created_at).toLocaleDateString()}</span>{stats!.best.url && <a href={stats!.best.url} target="_blank" rel="noreferrer">READ POST ↗</a>}</div></article>}
        <p className="data-note">Based on {recap.posts.length.toLocaleString()} posts collected via {recap.coverage.provider || "available public sources"}. {recap.coverage.complete ? "The public timeline reached the beginning of the selected year." : "This is a partial sample, not a complete account archive."} Engagement totals reflect current visible counts, not counts at publication.</p>
        <button className="create-button again-button" onClick={()=>{setRecap(null);setHandle("");setStoryIndex(0);}}>MAKE ANOTHER YEARBOOK ↗</button>
      </section>}
      <footer className="page-footer"><span>YEARBOOK © {year}</span><span>INDEPENDENT PROJECT · NOT AFFILIATED WITH X</span><span>PUBLIC DATA · NO LOGIN</span></footer>
    </main>
  );
}
