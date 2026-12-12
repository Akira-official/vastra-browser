import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPagePrompt, buildSelectionPrompt, AI_PROVIDERS, providerById } from '../src/features/ai/aiProviders.js';

test('page prompt includes instruction, title, url and text', () => {
  const p = buildPagePrompt('summarize', { title: 'Photosynthesis', url: 'https://en.wikipedia.org/wiki/Photosynthesis', kind: 'page', text: '## Photosynthesis\nPlants make food.' });
  assert.match(p, /^Summarise this/);
  assert.match(p, /"Photosynthesis"/);
  assert.match(p, /wikipedia\.org/);
  assert.match(p, /Plants make food\./);
});

test('selection on the page wins over the whole page', () => {
  const p = buildPagePrompt('explain', { title: 'T', url: 'https://x.test/', kind: 'page', text: 'whole page', selection: 'just this bit' });
  assert.match(p, /just this bit/);
  assert.doesNotMatch(p, /whole page/);
});

test('YouTube and PDF prompts point the AI at the link', () => {
  const yt = buildPagePrompt('keypoints', { title: 'A talk', url: 'https://www.youtube.com/watch?v=abc', kind: 'youtube', description: 'About science' });
  assert.match(yt, /YouTube video/);
  assert.match(yt, /About science/);
  const pdf = buildPagePrompt('summarize', { title: 'Report', url: 'https://x.test/a.pdf', kind: 'pdf', text: '' });
  assert.match(pdf, /open and read it/);
});

test('truncated pages say so', () => {
  const p = buildPagePrompt('summarize', { title: 'Long', url: 'https://x.test/', kind: 'page', text: 'abc', truncated: true });
  assert.match(p, /first part/);
});

test('selection prompts per action, with source', () => {
  const p = buildSelectionPrompt('reply', 'Can we meet Friday?', { title: 'Inbox', url: 'https://mail.test/' });
  assert.match(p, /reply/i);
  assert.match(p, /Can we meet Friday\?/);
  assert.match(p, /Inbox/);
});

test('providers have unique ids and https urls; unknown id falls back', () => {
  const ids = AI_PROVIDERS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of AI_PROVIDERS) assert.match(p.url, /^https:\/\//);
  assert.equal(providerById('nope').id, AI_PROVIDERS[0].id);
});
