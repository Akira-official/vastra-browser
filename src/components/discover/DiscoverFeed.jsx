import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  Sparkles, SlidersHorizontal, BookmarkPlus, BookmarkCheck, Headphones, MoreHorizontal, EyeOff, RefreshCw,
  X, Plus, Check, ShieldCheck, Rss,
} from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useUIStore } from '@/store/uiStore';
import { Favicon } from '@/components/ui/Favicon';
import { toast } from '@/components/overlays/Toast';
import { cn } from '@/utils/cn';
import {
  CATEGORIES, BUILTIN_SOURCES, useDiscoverStore, activeSources, loadSource, cachedItems, mergeItems, timeAgo, hostOf,
} from '@/features/discover/discover';
import { sendToAI } from '@/features/ai/aiActions';
import { useListenStore } from '@/features/listen/listen';
import { WeatherWidget } from '@/widgets/components/Live';

const PAGE = 12;
const openUrl = (url) => useTabStore.getState().openWeb(url, useWorkspaceStore.getState().activeId);

// Discover: stories from the sources you choose, fetched by Vastra itself.
export function DiscoverFeed() {
  const category = useDiscoverStore((s) => s.category);
  const setCategory = useDiscoverStore((s) => s.setCategory);
  const disabled = useDiscoverStore((s) => s.disabled);
  const custom = useDiscoverStore((s) => s.custom);
  const muted = useDiscoverStore((s) => s.muted);
  const [lists, setLists] = useState([]);
  const [loading, setLoading] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const sentinel = useRef(null);

  const sources = useMemo(() => activeSources(category), [category, disabled, custom]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async (force = false) => {
    setLists(sources.map(cachedItems));
    setLoading(true);
    const results = [];
    // A few at a time: kind to slow connections and to the sites.
    for (let i = 0; i < sources.length; i += 4) {
      const batch = sources.slice(i, i + 4);
      const got = await Promise.all(batch.map((src) => loadSource(src, { force }).catch(() => cachedItems(src))));
      results.push(...got);
      setLists([...results, ...sources.slice(results.length).map(cachedItems)]);
    }
    setLoading(false);
  }, [sources]);

  useEffect(() => { setShown(PAGE); load(false); }, [load]);

  const items = useMemo(() => mergeItems(lists, muted), [lists, muted]);

  // Endless scroll: reveal more as you reach the end.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setShown((n) => Math.min(items.length, n + PAGE));
    }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [items.length]);

  const briefMe = () => {
    const top = items.slice(0, 12);
    if (!top.length) { toast.info('Stories are still loading — try again in a moment.'); return; }
    const label = CATEGORIES.find((c) => c.id === category)?.label || 'today';
    const list = top.map((it, i) => `${i + 1}. ${it.title} (${it.source})${it.summary ? ` — ${it.summary.slice(0, 180)}` : ''}\n${it.link}`).join('\n\n');
    sendToAI(`Give me a one-minute brief of these ${label === 'For you' ? 'top' : label} stories. Group related ones, lead with what matters most, keep it to short bullet points, and end with one line on what to watch next.\n\n${list}`);
  };

  return (
    <section className="mx-auto mt-10 w-full max-w-5xl" aria-label="Discover">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif-display text-[30px] leading-none text-ink">Discover</h2>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-soft"><ShieldCheck size={12} className="text-emerald-500" /> Fetched by Vastra from the sources you pick — no ads, no tracking, no account.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={briefMe} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-[12px] font-semibold text-accent-fg shadow-sm hover:brightness-105">
            <Sparkles size={13} /> Brief me
          </button>
          <button type="button" onClick={() => load(true)} aria-label="Refresh" className="grid h-9 w-9 place-items-center rounded-full border border-border/70 bg-card/70 text-ink-soft hover:text-ink">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button type="button" onClick={() => setSourcesOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 bg-card/70 px-3 text-[12px] text-ink-soft hover:text-ink">
            <SlidersHorizontal size={13} /> Sources
          </button>
        </div>
      </div>

      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={cn(
              'shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors',
              c.id === category ? 'bg-ink text-[rgb(var(--bg))] shadow-sm' : 'bg-card/70 text-ink-soft hover:bg-card hover:text-ink',
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      {category === 'weather' && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <WeatherWidget />
          <div className="v-card v-widget flex flex-col justify-center p-5 text-[12.5px] text-ink-soft">
            Weather comes straight from Open-Meteo for your area. Add a weather or climate feed in Sources to see stories here too.
          </div>
        </div>
      )}

      {!items.length && (
        <div className="grid h-40 place-items-center rounded-[22px] border border-dashed border-border/70 text-[12px] text-ink-soft">
          {loading ? 'Gathering stories…' : sources.length ? "Couldn't reach these sources right now." : 'No sources for this topic yet — add one in Sources.'}
        </div>
      )}

      <div className="grid grid-flow-row-dense auto-rows-[minmax(120px,auto)] grid-cols-1 gap-3 sm:grid-cols-6">
        {items.slice(0, shown).map((it, i) => <StoryCard key={it.id} item={it} hero={i % 9 === 0 && !!it.image} />)}
      </div>
      <div ref={sentinel} className="h-8" />
      {items.length > 0 && shown >= items.length && !loading && (
        <p className="pb-6 text-center text-[11.5px] text-ink-soft">You're all caught up · <button type="button" onClick={() => load(true)} className="text-accent hover:underline">Refresh</button></p>
      )}

      {sourcesOpen && <SourcesDialog onClose={() => setSourcesOpen(false)} onChanged={() => load(true)} />}
    </section>
  );
}

function StoryCard({ item, hero }) {
  const saved = useDiscoverStore((s) => s.saved.some((x) => x.url === item.link));
  const saveForLater = useDiscoverStore((s) => s.saveForLater);
  const removeSaved = useDiscoverStore((s) => s.removeSaved);
  const muteHost = useDiscoverStore((s) => s.muteHost);
  const [menu, setMenu] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const hasImg = !!item.image && imgOk;

  const summarise = (e) => {
    e.stopPropagation();
    sendToAI(`Summarise this story in a few bullet points, then one line on why it matters. If you can, open the link for the full article.\n\n"${item.title}" — ${item.source}\n${item.link}${item.summary ? `\n\nPreview: ${item.summary}` : ''}`);
  };
  const listen = (e) => {
    e.stopPropagation();
    useListenStore.getState().start(`${item.title}. ${item.summary || ''}`, item.title);
  };
  const toggleSave = (e) => {
    e.stopPropagation();
    if (saved) removeSaved(item.link);
    else { saveForLater({ url: item.link, title: item.title, image: item.image, source: item.source }); toast.success('Saved to Read later'); }
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      onClick={() => openUrl(item.link)}
      className={cn(
        'v-card v-widget group relative flex cursor-pointer flex-col overflow-hidden transition-transform hover:-translate-y-0.5',
        hero ? 'sm:col-span-4 sm:row-span-2' : hasImg ? 'sm:col-span-2 sm:row-span-2' : 'sm:col-span-2',
      )}
    >
      {hasImg && (
        <div className={cn('relative overflow-hidden', hero ? 'h-[260px]' : 'h-[140px]')}>
          <img src={item.image} alt="" loading="lazy" onError={() => setImgOk(false)} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
          {hero && <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />}
          {hero && (
            <h3 className="absolute inset-x-4 bottom-3 line-clamp-3 font-serif-display text-[24px] leading-tight text-white drop-shadow">{item.title}</h3>
          )}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col p-3.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[10.5px] text-ink-soft">
          <Favicon url={item.link} size={12} />
          <span className="truncate font-medium">{item.source}</span>
          <span>·</span>
          <span className="shrink-0">{timeAgo(item.ts)}</span>
        </div>
        {!(hero && hasImg) && <h3 className={cn('line-clamp-3 font-semibold leading-snug text-ink group-hover:text-accent', hasImg ? 'text-[13px]' : 'text-[14px]')}>{item.title}</h3>}
        {(!hasImg || hero) && item.summary && <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-ink-soft">{item.summary}</p>}
        <div className="mt-auto flex items-center gap-0.5 pt-2 opacity-70 transition-opacity group-hover:opacity-100">
          <CardButton label="Summarise with AI" onClick={summarise}><Sparkles size={13} /></CardButton>
          <CardButton label={saved ? 'Saved — remove' : 'Read later'} onClick={toggleSave} active={saved}>{saved ? <BookmarkCheck size={13} /> : <BookmarkPlus size={13} />}</CardButton>
          <CardButton label="Listen" onClick={listen}><Headphones size={13} /></CardButton>
          <div className="relative ml-auto">
            <CardButton label="More" onClick={(e) => { e.stopPropagation(); setMenu((v) => !v); }}><MoreHorizontal size={13} /></CardButton>
            {menu && (
              <div className="absolute bottom-8 right-0 z-10 w-44 rounded-xl border border-border bg-elevated p-1 shadow-pop" onClick={(e) => e.stopPropagation()}>
                <button type="button" onClick={() => { muteHost(item.host); setMenu(false); toast.info(`You won't see ${item.host} here again.`); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">
                  <EyeOff size={12} /> Hide {item.host}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.article>
  );
}

function CardButton({ label, onClick, active, children }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className={cn('grid h-7 w-7 place-items-center rounded-lg transition-colors hover:bg-muted', active ? 'text-accent' : 'text-ink-soft hover:text-ink')}>
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
function SourcesDialog({ onClose, onChanged }) {
  const disabled = useDiscoverStore((s) => s.disabled);
  const custom = useDiscoverStore((s) => s.custom);
  const muted = useDiscoverStore((s) => s.muted);
  const { toggleSource, addSource, removeSource, unmuteHost } = useDiscoverStore.getState();
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const [url, setUrl] = useState('');
  const [cat, setCat] = useState('foryou');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNativeOverlay('discover-sources', true);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); setNativeOverlay('discover-sources', false); };
  }, [onClose, setNativeOverlay]);

  const add = async (e) => {
    e.preventDefault();
    let u = url.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    u = u.replace(/^http:/i, 'https:');
    setBusy(true);
    const res = window.vastra?.feeds?.fetch ? await window.vastra.feeds.fetch(u).catch(() => null) : { ok: true, text: '' };
    setBusy(false);
    if (!res?.ok) { toast.error(`That doesn't look like a feed (${res?.error || 'unreachable'}). Try the site's RSS link.`); return; }
    const title = /<title[^>]*>([^<]{1,80})<\/title>/i.exec(res.text || '')?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    addSource({ name: title || hostOf(u), url: res.finalUrl || u, cat });
    setUrl('');
    toast.success(`Added ${title || hostOf(u)}`);
    onChanged?.();
  };

  const groups = CATEGORIES.filter((c) => c.id !== 'foryou' && c.id !== 'weather');

  return createPortal(
    <div className="fixed inset-0 z-[150] grid place-items-center p-6">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" onMouseDown={onClose} />
      <div role="dialog" aria-label="Discover sources" className="relative flex max-h-[min(720px,calc(100vh-48px))] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop">
        <div className="flex items-center gap-2 border-b border-border/70 px-5 py-4">
          <Rss size={16} className="text-accent" />
          <div className="flex-1">
            <div className="text-[14px] font-semibold text-ink">Your sources</div>
            <div className="text-[11px] text-ink-soft">Turn sources on or off, add any RSS feed — a blog, a YouTube channel, a subreddit.</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><X size={15} /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <form onSubmit={add} className="rounded-xl border border-border/70 bg-card/60 p-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Add a feed</div>
            <div className="flex flex-wrap gap-1.5">
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/feed  ·  youtube.com/feeds/videos.xml?channel_id=…  ·  reddit.com/r/india/.rss"
                className="h-9 min-w-[240px] flex-1 rounded-lg border border-border bg-card px-3 text-[12px] outline-none focus:border-accent/60" />
              <select value={cat} onChange={(e) => setCat(e.target.value)} className="h-9 rounded-lg border border-border bg-card px-2 text-[12px]" aria-label="Topic">
                <option value="foryou">For you</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </select>
              <button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-1 rounded-lg bg-accent px-3 text-[12px] font-semibold text-accent-fg disabled:opacity-60"><Plus size={13} /> {busy ? 'Checking…' : 'Add'}</button>
            </div>
          </form>

          {custom.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Added by you</div>
              <ul className="space-y-1">
                {custom.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] hover:bg-muted/60">
                    <Favicon url={s.url} size={14} />
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span className="text-[10.5px] text-ink-soft">{CATEGORIES.find((c) => c.id === s.cat)?.label}</span>
                    <button type="button" onClick={() => { removeSource(s.id); onChanged?.(); }} aria-label={`Remove ${s.name}`} className="grid h-6 w-6 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-rose-500"><X size={12} /></button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {groups.map((g) => {
            const list = BUILTIN_SOURCES.filter((s) => s.cat === g.id);
            if (!list.length) return null;
            return (
              <div key={g.id}>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">{g.label}</div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((s) => {
                    const on = !disabled.includes(s.id);
                    return (
                      <button key={s.id} type="button" onClick={() => { toggleSource(s.id); onChanged?.(); }} aria-pressed={on}
                        className={cn('flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors', on ? 'border-accent/60 bg-accent-soft text-ink' : 'border-border text-ink-soft hover:bg-muted')}>
                        <Favicon url={s.url} size={12} /> {s.name} {on && <Check size={11} className="text-accent" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {muted.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">Hidden sites</div>
              <div className="flex flex-wrap gap-1.5">
                {muted.map((h) => (
                  <button key={h} type="button" onClick={() => unmuteHost(h)} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11.5px] text-ink-soft hover:text-ink">
                    {h} <X size={11} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
