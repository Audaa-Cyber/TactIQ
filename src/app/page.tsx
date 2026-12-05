"use client";

import { FormEvent, useMemo, useState } from "react";

type Post = { id: string; text: string; created_at: string; created_timestamp?: number; likes?: number; reposts?: number; replies?: number; views?: number; url?: string };
type Profile = { name: string; screen_name: string; avatar_url?: string | null; banner_url?: string | null; description?: string; followers?: number; following?: number; statuses?: number };
type Recap = { profile: Profile; posts: Post[]; year: number; coverage: { pages: number; complete: boolean; note: string } };

const fmt = (n: number) => Intl.NumberFormat("en", { notation: n > 9999 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);
const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export default function Home() {
  const [handle, setHandle] = useState("");
  const [year, setYear] = useState(2026);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [recap, setRecap] = useState<Recap | null>(null);

  async function generate(e: FormEvent) {
    e.preventDefault();
    const clean = handle.trim().replace(/^@/, "").replace(/https?:\/\/(www\.)?x\.com\//, "").split(/[/?#]/)[0];
    if (!/^[A-Za-z0-9_]{1,15}$/.test(clean)) { setError("Enter a valid X username."); return; }
    setBusy(true); setError(""); setRecap(null); setProgress("Finding profile…");
    try {
      const res = await fetch(`/api/recap?handle=${encodeURIComponent(clean)}&year=${year}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't retrieve this profile.");
      setRecap(data);
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setBusy(false); setProgress(""); }
  }

  const stats = useMemo(() => {
    if (!recap) return null;
    const posts = recap.posts;
    const total = (key: "likes" | "reposts" | "replies") => posts.reduce((sum, p) => sum + (p[key] || 0), 0);
    const months = monthNames.map((name, i) => ({ name, count: posts.filter(p => new Date(p.created_at).getMonth() === i).length }));
    const best = [...posts].sort((a,b) => (b.likes || 0) - (a.likes || 0))[0];
    const active = [...months].sort((a,b) => b.count-a.count)[0];
    const words = new Map<string, number>();
    const stop = new Set(["the","and","for","you","that","this","with","are","was","but","have","from","your","just","not","what","when","how","its","it's","they","their","our","all","can","will","about","into","out","one","who","get","got","like","more","than","been","being","http","https","t","co"]);
    posts.forEach(p => (p.text.toLowerCase().match(/[a-z][a-z0-9_]{3,}/g) || []).forEach(w => { if (!stop.has(w)) words.set(w, (words.get(w)||0)+1); }));
    const topWords = [...words.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5);
    return { count: posts.length, likes: total("likes"), reposts: total("reposts"), replies: total("replies"), months, best, active, topWords, avg: posts.length ? Math.round((total("likes")+total("reposts")+total("replies"))/posts.length) : 0 };
  }, [recap]);

  return (
    <main className="shell">
      <nav className="nav"><a className="wordmark" href="#"><span className="mark">x</span> wrapped<span className="year-tag">{year}</span></a><span className="nav-note">YOUR YEAR, IN POSTS.</span><a className="nav-link" href="https://github.com/Audaa-Cyber/TactIQ" target="_blank" rel="noreferrer">OPEN SOURCE ↗</a></nav>
      {!recap ? <section className="hero">
        <div className="eyebrow"><span className="pulse"/> THE YEAR ON X, REPLAYED</div>
        <h1>Your year.<br/><em>In posts.</em></h1>
        <p className="intro">A little look back at everything you put out into the world. Your posts, your patterns, your standout moments.</p>
        <form className="search" onSubmit={generate}>
          <span className="at">@</span><input value={handle} onChange={e=>setHandle(e.target.value)} placeholder="Enter your X username" aria-label="X username" disabled={busy}/>
          <select value={year} onChange={e=>setYear(Number(e.target.value))} aria-label="Recap year"><option value="2026">2026</option><option value="2025">2025</option><option value="2024">2024</option></select>
          <button disabled={busy}>{busy ? "COLLECTING…" : "MAKE MY RECAP ↗"}</button>
        </form>
        {busy && <div className="progress">{progress || "Collecting public posts. This can take a moment."}<span className="loader"/></div>}
        {error && <p className="error">{error}</p>}
        <div className="privacy"><span>↗</span> No X login. No account. No data stored by us.</div>
        <div className="hero-bottom"><span>BUILT FOR THE CHRONICALLY ONLINE</span><span>01 / 03</span></div>
      </section> : <section className="results">
        <div className="result-top"><button className="back" onClick={()=>setRecap(null)}>← NEW RECAP</button><span className="eyebrow">YOUR {year.toString()} ON X</span><button className="back" onClick={()=>window.print()}>SAVE RECAP ↗</button></div>
        <div className="profile"><img src={recap.profile.avatar_url || ""} alt="" /><div><h2>{recap.profile.name}</h2><p>@{recap.profile.screen_name}</p></div><span className="profile-year">{year}</span></div>
        <div className="results-heading"><h1>The year<br/><em>you showed up.</em></h1><p>{recap.coverage.note}</p></div>
        <div className="stat-grid">
          <article className="stat-card big"><span>POSTS PUBLISHED</span><strong>{fmt(stats!.count)}</strong><small>posts collected from {year}</small></article>
          <article className="stat-card"><span>LIKES RECEIVED</span><strong>{fmt(stats!.likes)}</strong><small>on collected posts</small></article>
          <article className="stat-card"><span>REPOSTS</span><strong>{fmt(stats!.reposts)}</strong><small>on collected posts</small></article>
          <article className="stat-card"><span>REPLIES</span><strong>{fmt(stats!.replies)}</strong><small>on collected posts</small></article>
          <article className="stat-card"><span>AVG. ENGAGEMENT</span><strong>{fmt(stats!.avg)}</strong><small>interactions per post</small></article>
        </div>
        <div className="insights">
          <article className="panel activity"><div className="panel-label">01 / YOUR RHYTHM</div><h3>You were most active in <em>{stats!.active.name}</em>.</h3><div className="bars">{stats!.months.map(m=><div className="bar-wrap" key={m.name}><div className="bar" style={{height:`${Math.max(4,(m.count/Math.max(1,...stats!.months.map(x=>x.count)))*100)}%`}}/><span>{m.name}</span></div>)}</div></article>
          <article className="panel vocab"><div className="panel-label">02 / YOUR VOCABULARY</div><h3>Words you kept coming back to.</h3><div className="word-list">{stats!.topWords.length ? stats!.topWords.map(([w,n])=><div key={w}><span>{w}</span><b>{n}</b></div>) : <p>Not enough text to find a pattern yet.</p>}</div></article>
        </div>
        {stats!.best && <article className="best-post"><div className="panel-label">03 / YOUR TOP POST · BY LIKES</div><p>{stats!.best.text}</p><div className="post-meta"><span>♥ {fmt(stats!.best.likes||0)}</span><span>↻ {fmt(stats!.best.reposts||0)}</span><span>↗ {new Date(stats!.best.created_at).toLocaleDateString()}</span>{stats!.best.url && <a href={stats!.best.url} target="_blank" rel="noreferrer">VIEW POST ↗</a>}</div></article>}
        <div className="footnote">Based on {recap.posts.length.toLocaleString()} public posts returned by FxEmbed. {recap.coverage.complete ? "The requested year appears fully covered." : "This is a partial sample, not a complete account archive."} Engagement totals reflect current visible counts, not counts at publication.</div>
        <button className="again" onClick={()=>{setRecap(null);setHandle("")}}>MAKE ANOTHER RECAP ↗</button>
      </section>}
      <footer><span>© {year} X WRAPPED</span><span>INDEPENDENT COMMUNITY PROJECT · NOT AFFILIATED WITH X</span><span>DATA BY FXEMBED</span></footer>
    </main>
  );
}