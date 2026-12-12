import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('MCP server accepts id zero and advertises core semantic tools', async () => {
  const child = spawn(process.execPath, ['mcp-server.cjs'], {
    cwd: root,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.stdin.end([
    JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: {} }),
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  ].join('\n') + '\n');
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, stderr);
  const responses = stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line));
  assert.equal(responses.find((item) => item.id === 0)?.result?.capabilities?.tools != null, true);
  const tools = responses.find((item) => item.id === 1)?.result?.tools || [];
  const names = new Set(tools.map((tool) => tool.name));
  assert.equal(names.has('observe'), true);
  assert.equal(names.has('tab_create'), true);
  assert.equal(names.has('page_get_text'), true);
});

