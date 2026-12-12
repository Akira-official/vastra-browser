import test from 'node:test';
import assert from 'node:assert/strict';
import { isLocalHost, isUrlLike, prettyLabel, resolveNavigationInput } from '../src/utils/navigationCore.js';

const search = (query) => `https://search.example/?q=${encodeURIComponent(query)}`;

test('recognizes domains, local servers, IP addresses, and explicit schemes', () => {
  assert.equal(isUrlLike('example.com/docs'), true);
  assert.equal(isUrlLike('localhost:5173'), true);
  assert.equal(isUrlLike('192.168.1.5:8080'), true);
  assert.equal(isUrlLike('[::1]:3000'), true);
  assert.equal(isUrlLike('mailto:hello@example.com'), true);
  assert.equal(isUrlLike('calm browser'), false);
});

test('uses HTTP for local development and HTTPS for public hosts', () => {
  assert.equal(resolveNavigationInput('localhost:5173', search), 'http://localhost:5173');
  assert.equal(resolveNavigationInput('[::1]:3000', search), 'http://[::1]:3000');
  assert.equal(resolveNavigationInput('192.168.0.12/admin', search), 'http://192.168.0.12/admin');
  assert.equal(resolveNavigationInput('example.com', search), 'https://example.com');
});

test('preserves schemes and routes plain text to the selected search provider', () => {
  assert.equal(resolveNavigationInput('https://example.com', search), 'https://example.com');
  assert.equal(resolveNavigationInput('mailto:hello@example.com', search), 'mailto:hello@example.com');
  assert.equal(resolveNavigationInput('best calm browser', search), 'https://search.example/?q=best%20calm%20browser');
  assert.equal(resolveNavigationInput('   ', search), null);
});

test('labels URLs without www and keeps their meaningful path', () => {
  assert.equal(prettyLabel('https://www.example.com/docs/start'), 'example.com/docs/start');
  assert.equal(prettyLabel('not a url'), 'not a url');
});

test('detects private and loopback hosts', () => {
  assert.equal(isLocalHost('10.0.0.2'), true);
  assert.equal(isLocalHost('172.31.0.5'), true);
  assert.equal(isLocalHost('172.32.0.5'), false);
  assert.equal(isLocalHost('device.local:8000'), true);
});
