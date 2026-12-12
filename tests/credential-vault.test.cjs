const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv, normalizeRecord } = require('../electron/main/credential-vault.cjs');

test('parseCsv handles Chrome-style quoted password exports', () => {
  const rows = parseCsv('name,url,username,password\r\n"Work, portal",https://example.com,"me@example.com","p""ass"\r\n');
  assert.deepEqual(rows, [
    ['name', 'url', 'username', 'password'],
    ['Work, portal', 'https://example.com', 'me@example.com', 'p"ass'],
  ]);
});

test('normalizeRecord only keeps safe web origins and bounded password fields', () => {
  const credential = normalizeRecord('passwords', {
    name: ' Example ',
    url: 'example.com/login',
    username: 'person@example.com',
    password: 'secret',
  });
  assert.equal(credential.name, 'Example');
  assert.equal(credential.url, 'https://example.com/login');
  assert.equal(credential.username, 'person@example.com');
  assert.equal(credential.password, 'secret');

  const unsafe = normalizeRecord('passwords', { url: 'javascript:alert(1)' });
  assert.equal(unsafe.url, '');
});
