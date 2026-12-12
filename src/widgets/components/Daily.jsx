import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check, Square, Plus, BookOpen, History as HistoryIcon, Mail, CalendarDays, RefreshCw, ExternalLink, Link2,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Favicon } from '@/components/ui/Favicon';
import { useTabStore } from '@/store/tabStore';
import { useHistoryStore } from '@/store/historyStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useUIStore } from '@/store/uiStore';
import { useSessionStore } from '@/store/sessionStore';
import { cn } from '@/utils/cn';
import { usePrefsStore } from '@/store/prefsStore';
import { useDiscoverStore } from '@/features/discover/discover';

// ---------------------------------------------------------------------------
// Shared task list (the Tasks widget and the Today card show the same list).
const TASKS_KEY = 'vastra.w.tasks';
const TASKS_EVENT = 'vastra:tasks-changed';
function readTasks() {
  try { const raw = localStorage.getItem(TASKS_KEY); return raw ? JSON.parse(raw) : [{ id: 1, text: 'Open Vastra and breathe', done: false }]; }
  catch { return []; }
}
export function useSharedTasks() {
  const [items, setItemsState] = useState(readTasks);
  useEffect(() => {
    const sync = () => setItemsState(readTasks());
    window.addEventListener(TASKS_EVENT, sync);
    return () => window.removeEventListener(TASKS_EVENT, sync);
  }, []);
  const setItems = useCallback((next) => {
    setItemsState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      try { localStorage.setItem(TASKS_KEY, JSON.stringify(value)); } catch { /* full */ }
      setTimeout(() => window.dispatchEvent(new Event(TASKS_EVENT)), 0);
      return value;
    });
  }, []);
  return [items, setItems];
}

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url || ''; } };

// "Continue reading": recent pages that look like something you read —
// articles, docs, posts — not search results, inboxes or home pages.
const NOT_READING = /(^|\.)(chatgpt\.com|claude\.ai|perplexity\.ai|copilot\.microsoft\.com|google\.[a-z.]+|bing\.com|duckduckgo\.com|mail\.google\.com|accounts\.google\.com|calendar\.google\.com|web\.whatsapp\.com|discord\.com|instagram\.com|twitch\.tv|localhost)$/i;
function looksLikeReading(entry) {
  try {
    const u = new URL(entry.url);
    if (!/^https?:$/.test(u.protocol) || NOT_READING.test(u.hostname)) return false;
    if (/\/(search|results|login|signin|account|settings)\b/i.test(u.pathname)) return false;
    const depth = u.pathname.split('/').filter(Boolean).length;
    return depth >= 1 && (entry.title || '').length >= 18;
  } catch { return false; }
}

// ---------------------------------------------------------------------------
// Today: your open tasks, the tabs you were just using, and pages to pick
// back up — one card instead of three widgets.
export function DailyWidget() {
  const [tasks, setTasks] = useSharedTasks();
  const [input, setInput] = useState('');
  const ws = useWorkspaceStore((s) => s.activeId);
  const tabs = useTabStore((s) => s.tabs);
  const activeId = useTabStore((s) => s.activeId);
  const setActive = useTabStore((s) => s.setActive);
  const openWeb = useTabStore((s) => s.openWeb);
  const entries = useHistoryStore((s) => s.entries);

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const openTasks = tasks.filter((t) => !t.done);
  const doneToday = tasks.length - openTasks.length;

  const recentTabs = useMemo(() => tabs
    .filter((t) => t.workspaceId === ws && t.kind === 'web' && !t.glance && t.id !== activeId)
    .sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0))
    .slice(0, 4), [tabs, ws, activeId]);

  const saved = useDiscoverStore((s) => s.saved);
  const reading = useMemo(() => {
    const open = new Set(tabs.map((t) => t.url));
    const fromQueue = saved.filter((it) => !open.has(it.url)).slice(0, 4).map((it) => ({ id: it.id, url: it.url, title: it.title, favicon: null }));
    const weekAgo = Date.now() - 7 * 86400000;
    const seen = new Set(fromQueue.map((it) => it.url));
    const out = [...fromQueue];
    for (const e of entries) {
      if ((e.ts || 0) < weekAgo) break;
      if (open.has(e.url) || seen.has(e.url) || !looksLikeReading(e)) continue;
      seen.add(e.url);
      out.push(e);
      if (out.length >= 4) break;
    }
    return out;
  }, [entries, tabs, saved]);

  const add = () => {
    const text = input.trim();
    if (!text) return;
    setTasks((prev) => [...prev, { id: Date.now(), text, done: false }]);
    setInput('');
  };

  return (
    <Card className="v-widget h-full p-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Today</div>
          <div className="font-serif-display text-[22px] leading-tight text-ink">{today}</div>
        </div>
        <div className="text-right text-[10.5px] text-ink-soft">
          {openTasks.length ? `${openTasks.length} to do` : 'All clear'}{doneToday ? ` · ${doneToday} done` : ''}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {/* Tasks */}
        <section className="min-w-0">
          <SectionTitle icon={Check}>Tasks</SectionTitle>
          <ul className="space-y-1">
            {openTasks.slice(0, 4).map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: true } : x)))}
                  className="group flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left text-[12px] text-ink hover:bg-muted/60"
                >
                  <Square size={13} className="shrink-0 text-ink-soft group-hover:hidden" />
                  <Check size={13} className="hidden shrink-0 text-accent group-hover:block" />
                  <span className="truncate">{t.text}</span>
                </button>
              </li>
            ))}
            {!openTasks.length && <li className="px-1 text-[11.5px] text-ink-soft">Nothing on your list.</li>}
          </ul>
          <div className="mt-2 flex items-center gap-1.5">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
              placeholder="Add a task…"
              className="h-7 min-w-0 flex-1 rounded-md border border-border/70 bg-card/70 px-2 text-[11.5px] outline-none focus:border-accent/60"
            />
            <button type="button" onClick={add} aria-label="Add task" className="grid h-7 w-7 place-items-center rounded-md bg-accent text-accent-fg hover:brightness-105">
              <Plus size={13} />
            </button>
          </div>
        </section>

        {/* Recent tabs */}
        <section className="min-w-0">
          <SectionTitle icon={HistoryIcon}>Jump back in</SectionTitle>
          <ul className="space-y-0.5">
            {recentTabs.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => setActive(t.id)} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-muted/60">
                  <Favicon url={t.url} src={t.favicon} size={14} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] text-ink">{t.title || hostOf(t.url)}</span>
                    <span className="block truncate text-[10px] text-ink-soft">{hostOf(t.url)}{t.asleep ? ' · asleep' : ''}</span>
                  </span>
                </button>
              </li>
            ))}
            {!recentTabs.length && <li className="px-1 text-[11.5px] text-ink-soft">Tabs you open will show up here.</li>}
          </ul>
        </section>

        {/* Continue reading */}
        <section className="min-w-0">
          <SectionTitle icon={BookOpen}>Continue reading</SectionTitle>
          <ul className="space-y-0.5">
            {reading.map((e) => (
              <li key={e.id || e.url}>
                <button type="button" onClick={() => openWeb(e.url, ws)} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-muted/60">
                  <Favicon url={e.url} src={e.favicon} size={14} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] text-ink">{e.title}</span>
                    <span className="block truncate text-[10px] text-ink-soft">{hostOf(e.url)}</span>
                  </span>
                </button>
              </li>
            ))}
            {!reading.length && <li className="px-1 text-[11.5px] text-ink-soft">Articles you read this week will wait here.</li>}
          </ul>
        </section>
      </div>
    </Card>
  );
}

function SectionTitle({ icon: Icon, children }) {
  return (
    <div className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">
      <Icon size={11} /> {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Google: unread Gmail (from your Google sign-in in Vastra) and today's
// calendar (from your calendar's private iCal address).
export function GoogleWidget({ settings: widgetSettings, onSettings }) {
  // The calendar link is shared with the Calendar widget and Split Home.
  const sharedIcs = usePrefsStore((s) => s.calendarIcsUrl);
  const settings = { ...widgetSettings, icsUrl: sharedIcs || widgetSettings?.icsUrl };
  const ws = useWorkspaceStore((s) => s.activeId);
  const openWeb = useTabStore((s) => s.openWeb);
  const [mail, setMail] = useState({ state: 'loading' });
  const [cal, setCal] = useState({ state: settings?.icsUrl ? 'loading' : 'setup' });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(settings?.icsUrl || '');
  const available = !!window.vastra?.home;

  const loadMail = useCallback(async () => {
    if (!available) { setMail({ state: 'unavailable' }); return; }
    setMail((m) => (m.state === 'ok' ? { ...m, refreshing: true } : { state: 'loading' }));
    const r = await window.vastra.home.gmailUnread().catch(() => ({ ok: false, reason: 'network' }));
    if (r?.ok) setMail({ state: 'ok', unread: r.unread, messages: r.messages || [] });
    else setMail({ state: r?.reason === 'signed-out' ? 'signed-out' : 'error' });
  }, [available]);

  const loadCal = useCallback(async (url = settings?.icsUrl) => {
    if (!url) { setCal({ state: 'setup' }); return; }
    if (!available) { setCal({ state: 'unavailable' }); return; }
    setCal({ state: 'loading' });
    const r = await window.vastra.home.calendarToday(url).catch(() => ({ ok: false, reason: 'network' }));
    if (r?.ok) setCal({ state: 'ok', events: r.events || [] });
    else setCal({ state: 'error', reason: r?.reason });
  }, [available, settings?.icsUrl]);

  useEffect(() => {
    loadMail();
    const id = setInterval(loadMail, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [loadMail]);
  useEffect(() => { loadCal(); }, [loadCal]);

  const saveCalendar = () => {
    const url = draft.trim();
    onSettings?.({ icsUrl: url || undefined });
    usePrefsStore.getState().setKey('calendarIcsUrl', url || null);
    setEditing(false);
    loadCal(url);
  };

  const signIn = async () => {
    const result = await useSessionStore.getState().signInWithGoogle?.();
    if (result?.ok) loadMail();
    else useUIStore.getState().setProfile(true, 'toolbar');
  };

  const fmtTime = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  return (
    <Card className="v-widget h-full p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">
          <span className="grid h-4 w-4 place-items-center rounded-full bg-white text-[9px] font-bold text-[#4285f4] shadow-sm">G</span>
          Google
        </div>
        <button type="button" onClick={() => { loadMail(); loadCal(); }} aria-label="Refresh" className="grid h-6 w-6 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink">
          <RefreshCw size={11} className={mail.refreshing || mail.state === 'loading' ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Gmail */}
      <div className="rounded-lg border border-border/60 bg-card/50 p-2.5">
        <div className="flex items-center gap-2">
          <Mail size={13} className="text-rose-500" />
          <span className="text-[12px] font-medium text-ink">Gmail</span>
          {mail.state === 'ok' && (
            <button type="button" onClick={() => openWeb('https://mail.google.com/mail/u/0/#inbox', ws)} className="ml-auto flex items-center gap-1 text-[11px] text-ink-soft hover:text-ink">
              <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-semibold', mail.unread ? 'bg-accent text-accent-fg' : 'bg-muted text-ink-soft')}>{mail.unread} unread</span>
              <ExternalLink size={10} />
            </button>
          )}
        </div>
        {mail.state === 'ok' && (
          mail.messages.length ? (
            <ul className="mt-1.5 space-y-0.5">
              {mail.messages.slice(0, 3).map((m, i) => (
                <li key={i}>
                  <button type="button" onClick={() => openWeb(m.url, ws)} className="w-full rounded-md px-1 py-0.5 text-left hover:bg-muted/60">
                    <span className="block truncate text-[11.5px] text-ink">{m.subject}</span>
                    <span className="block truncate text-[10px] text-ink-soft">{m.from}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-1 text-[11px] text-ink-soft">Inbox zero. Nice.</p>
        )}
        {mail.state === 'loading' && <p className="mt-1 text-[11px] text-ink-soft">Checking your inbox…</p>}
        {mail.state === 'signed-out' && (
          <div className="mt-1.5">
            <p className="text-[11px] text-ink-soft">Sign in to Google in Vastra to see unread mail here.</p>
            <button type="button" onClick={signIn} className="mt-1.5 rounded-md bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg hover:brightness-105">Sign in with Google</button>
          </div>
        )}
        {mail.state === 'error' && <p className="mt-1 text-[11px] text-ink-soft">Couldn't reach Gmail right now.</p>}
        {mail.state === 'unavailable' && <p className="mt-1 text-[11px] text-ink-soft">Available in the Vastra desktop app.</p>}
      </div>

      {/* Calendar */}
      <div className="mt-2 rounded-lg border border-border/60 bg-card/50 p-2.5">
        <div className="flex items-center gap-2">
          <CalendarDays size={13} className="text-sky-500" />
          <span className="text-[12px] font-medium text-ink">Today's calendar</span>
          {settings?.icsUrl && !editing && (
            <button type="button" onClick={() => { setDraft(settings.icsUrl); setEditing(true); }} className="ml-auto text-[10.5px] text-ink-soft hover:text-ink">Change</button>
          )}
        </div>

        {(cal.state === 'setup' || editing) ? (
          <div className="mt-1.5">
            <p className="text-[10.5px] leading-relaxed text-ink-soft">
              Paste your calendar's private iCal link. In Google Calendar: Settings → your calendar → <b>Secret address in iCal format</b>. Outlook and iCloud links work too.
            </p>
            <div className="mt-1.5 flex items-center gap-1.5">
              <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-border/70 bg-card/70 px-2 focus-within:border-accent/60">
                <Link2 size={11} className="shrink-0 text-ink-soft" />
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveCalendar(); }}
                  placeholder="https://calendar.google.com/…/basic.ics"
                  data-composite-input="true"
                  className="min-w-0 flex-1 bg-transparent text-[11px] outline-none"
                />
              </div>
              <button type="button" onClick={saveCalendar} className="rounded-md bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg hover:brightness-105">Save</button>
            </div>
            <button type="button" onClick={() => openWeb('https://calendar.google.com/calendar/u/0/r/settings', ws)} className="mt-1 text-[10.5px] text-accent hover:underline">Open Google Calendar settings</button>
          </div>
        ) : cal.state === 'ok' ? (
          cal.events.length ? (
            <ul className="mt-1.5 space-y-1">
              {cal.events.slice(0, 4).map((e, i) => (
                <li key={i} className="flex gap-2 text-[11.5px]">
                  <span className="w-[62px] shrink-0 tabular-nums text-ink-soft">{e.allDay ? 'All day' : fmtTime(e.start)}</span>
                  <span className="min-w-0 flex-1 truncate text-ink" title={e.location || undefined}>{e.title}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-1 text-[11px] text-ink-soft">Nothing scheduled today.</p>
        ) : cal.state === 'loading' ? (
          <p className="mt-1 text-[11px] text-ink-soft">Loading today's events…</p>
        ) : cal.state === 'unavailable' ? (
          <p className="mt-1 text-[11px] text-ink-soft">Available in the Vastra desktop app.</p>
        ) : (
          <p className="mt-1 text-[11px] text-ink-soft">
            {cal.reason === 'bad-url' ? 'That link should start with https:// or webcal://.' : cal.reason === 'not-ical' ? "That link isn't an iCal calendar." : "Couldn't load the calendar right now."}
          </p>
        )}
      </div>
    </Card>
  );
}
