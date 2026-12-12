'use strict';

// Data for the Home page "Google" card.
//
// Gmail: the signed-in Google web session (the same cookies every Vastra tab
// uses) can read Gmail's unread Atom feed — the endpoint Gmail notifier
// extensions have used for years. No OAuth scopes, no extra Google review,
// nothing stored: we read the count and the latest few subjects on demand.
//
// Calendar: Google only grants Calendar access through OAuth with a verified
// app, so instead the user pastes their calendar's private iCal address
// ("Secret address in iCal format" in Google Calendar settings). Any iCal
// feed works (Outlook, Proton, iCloud), and nothing leaves this computer
// except the request to that address.

const GMAIL_FEED = 'https://mail.google.com/mail/u/0/feed/atom';

function decodeEntities(text) {
  return String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .trim();
}

function tag(xml, name) {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  return m ? decodeEntities(m[1]) : '';
}

// Parse Gmail's Atom feed into { unread, messages: [{ subject, from, url, at }] }.
function parseGmailAtom(xml, limit = 5) {
  const text = String(xml || '');
  if (!/<feed[\s>]/i.test(text)) return null;
  const unread = Number.parseInt(tag(text, 'fullcount'), 10);
  const messages = [];
  const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
  let m;
  while ((m = entryRe.exec(text)) && messages.length < limit) {
    const entry = m[1];
    const link = /<link[^>]*href="([^"]+)"/i.exec(entry);
    const author = /<author>([\s\S]*?)<\/author>/i.exec(entry);
    messages.push({
      subject: tag(entry, 'title') || '(no subject)',
      from: author ? (tag(author[1], 'name') || tag(author[1], 'email')) : '',
      url: link ? decodeEntities(link[1]) : 'https://mail.google.com/mail/u/0/#inbox',
      at: tag(entry, 'issued') || tag(entry, 'modified') || '',
    });
  }
  return { unread: Number.isFinite(unread) ? unread : messages.length, messages };
}

async function fetchGmailUnread(ses) {
  if (!ses || typeof ses.fetch !== 'function') return { ok: false, reason: 'unavailable' };
  try {
    const res = await ses.fetch(GMAIL_FEED, { credentials: 'include', redirect: 'manual', cache: 'no-store' });
    if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
      return { ok: false, reason: 'signed-out' };
    }
    if (!res.ok) return { ok: false, reason: `http-${res.status}` };
    const parsed = parseGmailAtom(await res.text());
    if (!parsed) return { ok: false, reason: 'signed-out' };
    return { ok: true, ...parsed };
  } catch (error) {
    return { ok: false, reason: 'network', detail: String(error?.message || error) };
  }
}

// ---------------------------------------------------------------------------
// iCalendar (RFC 5545) — just enough to list today's events, including the
// common recurrence rules (daily / weekly by day / monthly / yearly).

function unfold(ics) {
  return String(ics || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

function parseIcsDate(value, params = '') {
  const v = String(value || '').trim();
  const allDay = /VALUE=DATE(?!-)/i.test(params) || /^\d{8}$/.test(v);
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const [, y, mo, d, h = '0', mi = '0', s = '0', z] = m;
  const date = z
    ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s))
    // Floating or TZID times: treated as this computer's local time, which is
    // right for the usual case of a calendar in your own timezone.
    : new Date(+y, +mo - 1, +d, +h, +mi, +s);
  return { date, allDay };
}

function parseIcsEvents(ics) {
  const lines = unfold(ics).split('\n');
  const events = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; continue; }
    if (line === 'END:VEVENT') { if (cur?.start) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const left = line.slice(0, idx);
    const value = line.slice(idx + 1);
    const [name, ...paramParts] = left.split(';');
    const params = paramParts.join(';');
    switch (name.toUpperCase()) {
      case 'SUMMARY': cur.title = value.replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/gi, ' ').trim(); break;
      case 'LOCATION': cur.location = value.replace(/\\,/g, ',').replace(/\\n/gi, ' ').trim(); break;
      case 'DTSTART': { const p = parseIcsDate(value, params); if (p) { cur.start = p.date; cur.allDay = p.allDay; } break; }
      case 'DTEND': { const p = parseIcsDate(value, params); if (p) cur.end = p.date; break; }
      case 'RRULE': cur.rrule = value; break;
      case 'EXDATE': value.split(',').forEach((v) => { const p = parseIcsDate(v, params); if (p) cur.exdates.push(p.date); }); break;
      case 'STATUS': cur.status = value.toUpperCase(); break;
      default: break;
    }
  }
  return events.filter((e) => e.status !== 'CANCELLED');
}

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// Does a (possibly recurring) event have an occurrence on `day`? Returns that
// occurrence's start Date, or null.
function occurrenceOn(event, day) {
  const start = event.start;
  const target = startOfDay(day);
  const withTime = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), start.getHours(), start.getMinutes(), start.getSeconds());
  const excluded = (d) => event.exdates.some((x) => sameDay(x, d));
  if (!event.rrule) {
    const end = event.end || start;
    // Multi-day events cover every day they span (end is exclusive for all-day).
    const lastDay = event.allDay ? new Date(end.getTime() - 1) : end;
    return target >= startOfDay(start) && target <= startOfDay(lastDay) ? start : null;
  }
  if (target < startOfDay(start)) return null;
  const rule = Object.fromEntries(event.rrule.split(';').map((kv) => kv.split('=')));
  const freq = (rule.FREQ || '').toUpperCase();
  const interval = Math.max(1, Number(rule.INTERVAL) || 1);
  if (rule.UNTIL) {
    const until = parseIcsDate(rule.UNTIL);
    if (until && target > until.date) return null;
  }
  const days = Math.round((target - startOfDay(start)) / 86400000);
  let hit = false;
  if (freq === 'DAILY') hit = days % interval === 0;
  else if (freq === 'WEEKLY') {
    const byDay = rule.BYDAY ? rule.BYDAY.split(',').map((x) => x.replace(/^[+-]?\d+/, '')) : [DAY_CODES[start.getDay()]];
    const weeks = Math.floor((startOfDay(target) - startOfDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() - start.getDay()))) / (7 * 86400000));
    hit = byDay.includes(DAY_CODES[target.getDay()]) && weeks % interval === 0;
  } else if (freq === 'MONTHLY') {
    const months = (target.getFullYear() - start.getFullYear()) * 12 + target.getMonth() - start.getMonth();
    hit = months % interval === 0 && target.getDate() === start.getDate();
  } else if (freq === 'YEARLY') {
    hit = (target.getFullYear() - start.getFullYear()) % interval === 0
      && target.getMonth() === start.getMonth() && target.getDate() === start.getDate();
  }
  if (hit && rule.COUNT) {
    // Approximate COUNT for daily rules only (the common case).
    if (freq === 'DAILY' && days / interval >= Number(rule.COUNT)) hit = false;
  }
  if (!hit || excluded(target)) return null;
  return withTime(target);
}

function eventsForDay(events, day = new Date()) {
  const out = [];
  for (const e of events) {
    const at = occurrenceOn(e, day);
    if (!at) continue;
    const duration = e.end && e.start ? e.end - e.start : 0;
    out.push({
      title: e.title || '(untitled)',
      location: e.location || '',
      allDay: !!e.allDay,
      start: at.toISOString(),
      end: duration > 0 && !e.allDay ? new Date(at.getTime() + duration).toISOString() : null,
    });
  }
  return out.sort((a, b) => (Number(b.allDay) - Number(a.allDay)) || (new Date(a.start) - new Date(b.start)));
}

function isAllowedCalendarUrl(url) {
  try {
    const u = new URL(String(url || '').trim().replace(/^webcal:/i, 'https:'));
    return u.protocol === 'https:' ? u.toString() : null;
  } catch { return null; }
}

async function fetchCalendarToday(ses, url, now = new Date()) {
  const target = isAllowedCalendarUrl(url);
  if (!target) return { ok: false, reason: 'bad-url' };
  try {
    const fetcher = ses && typeof ses.fetch === 'function' ? ses.fetch.bind(ses) : fetch;
    const res = await fetcher(target, { cache: 'no-store' });
    if (!res.ok) return { ok: false, reason: `http-${res.status}` };
    const text = await res.text();
    if (!/BEGIN:VCALENDAR/i.test(text)) return { ok: false, reason: 'not-ical' };
    return { ok: true, events: eventsForDay(parseIcsEvents(text), now) };
  } catch (error) {
    return { ok: false, reason: 'network', detail: String(error?.message || error) };
  }
}

module.exports = {
  parseGmailAtom, fetchGmailUnread,
  parseIcsEvents, eventsForDay, fetchCalendarToday, isAllowedCalendarUrl,
};
