const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseGmailAtom, parseIcsEvents, eventsForDay, isAllowedCalendarUrl,
} = require('../electron/main/google-home.cjs');

const ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed version="0.3" xmlns="http://purl.org/atom/ns#">
<title>Gmail - Inbox for someone@example.com</title>
<fullcount>12</fullcount>
<entry>
<title>Lunch &amp; plans</title>
<link rel="alternate" href="https://mail.google.com/mail/u/0?account_id=x&amp;message_id=1" type="text/html" />
<issued>2026-11-15T08:00:00Z</issued>
<author><name>Asha</name><email>asha@example.com</email></author>
</entry>
<entry>
<title></title>
<link rel="alternate" href="https://mail.google.com/mail/u/0?message_id=2" type="text/html" />
<author><email>noreply@example.com</email></author>
</entry>
</feed>`;

test('Gmail atom: unread count, subjects, senders and links', () => {
  const r = parseGmailAtom(ATOM);
  assert.equal(r.unread, 12);
  assert.equal(r.messages.length, 2);
  assert.equal(r.messages[0].subject, 'Lunch & plans');
  assert.equal(r.messages[0].from, 'Asha');
  assert.match(r.messages[0].url, /message_id=1/);
  assert.ok(!r.messages[0].url.includes('&amp;'));
  assert.equal(r.messages[1].subject, '(no subject)');
  assert.equal(r.messages[1].from, 'noreply@example.com');
});

test('Gmail atom: a sign-in page is not a feed', () => {
  assert.equal(parseGmailAtom('<html><body>Sign in</body></html>'), null);
});

const ICS = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT', 'SUMMARY:Standup', 'DTSTART:20261102T093000', 'DTEND:20261102T094500', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20261116', 'DTEND;VALUE=DATE:20261117', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Dentist\\, downtown', 'DTSTART:20261116T150000', 'DTEND:20261116T160000', 'LOCATION:Main St', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Cancelled thing', 'DTSTART:20261116T100000', 'STATUS:CANCELLED', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Daily walk', 'DTSTART:20261110T070000', 'RRULE:FREQ=DAILY;UNTIL=20261120T000000Z', 'EXDATE:20261116T070000', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('iCal: today\'s events with weekly recurrence, all-day, exdate and cancelled', () => {
  const events = parseIcsEvents(ICS);
  const monday = new Date(2026, 10, 16); // Mon 16 Nov 2026
  const today = eventsForDay(events, monday).map((e) => e.title);
  assert.deepEqual(today, ['Holiday', 'Standup', 'Dentist, downtown']);
  const tuesday = eventsForDay(events, new Date(2026, 10, 17)).map((e) => e.title);
  assert.deepEqual(tuesday, ['Daily walk']);
});

test('iCal: event times keep their duration', () => {
  const [dentist] = eventsForDay(parseIcsEvents(ICS), new Date(2026, 10, 16)).filter((e) => e.title.startsWith('Dentist'));
  assert.equal(new Date(dentist.end) - new Date(dentist.start), 60 * 60 * 1000);
  assert.equal(dentist.location, 'Main St');
});

test('calendar URLs: https and webcal only', () => {
  assert.match(isAllowedCalendarUrl('webcal://calendar.google.com/calendar/ical/x/basic.ics'), /^https:/);
  assert.ok(isAllowedCalendarUrl('https://outlook.office365.com/owa/calendar/x/calendar.ics'));
  assert.equal(isAllowedCalendarUrl('http://example.com/a.ics'), null);
  assert.equal(isAllowedCalendarUrl('file:///C:/a.ics'), null);
  assert.equal(isAllowedCalendarUrl('not a url'), null);
});
