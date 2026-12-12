import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Intercept CommonJS cache to mock electron clipboard in plain Node.js tests
const require = createRequire(import.meta.url);
const electronPath = require.resolve('electron');
const mockElectron = {
  clipboard: {
    text: '',
    readText() { return this.text; },
    writeText(val) { this.text = val; }
  }
};
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: mockElectron
};

// Now import the agent server
const { createAgentServer } = require('../electron/main/agent-server.cjs');

// Mock dependencies
const mockLog = () => {};
const mockTabs = new Map();

const mockAllManagers = () => [
  {
    tabs: mockTabs
  }
];

const mockViewForId = (id) => mockTabs.get(id) || null;

const mockDebugger = {
  attached: false,
  isAttached() { return this.attached; },
  attach() { this.attached = true; },
  detach() { this.attached = false; },
  async sendCommand(cmd, args) {
    if (cmd === 'DOM.getDocument') return { root: { nodeId: 1 } };
    if (cmd === 'DOM.querySelector') return { nodeId: 2 };
    if (cmd === 'DOM.setFileInputFiles') return { ok: true };
    return {};
  }
};

let mockUrl = 'https://example.com/test';

const mockWebContents = {
  getURL: () => mockUrl,
  getTitle: () => 'Test Page Title',
  isLoading: () => false,
  capturePage: async () => ({
    toDataURL: () => 'data:image/png;base64,bW9ja1NuYXBzaG90RGF0YQ==',
    toPNG: () => Buffer.from('mockSnapshotData')
  }),
  debugger: mockDebugger,
  executeJavaScript: async (code) => {
    if (code.includes('document.modelContext')) return { supported: false, tools: [], reason: 'WebMCP unavailable in mock page.' };
    if (code.includes('outerHTML')) return '<html><body>Mock HTML</body></html>';
    if (code.includes('textSample') && code.includes('contentKind')) return {
      title: 'Test Page Title', url: mockUrl, canonicalUrl: mockUrl,
      description: 'Mock page description', language: 'en', contentType: 'text/html',
      contentKind: 'article', readyState: 'complete', loading: false,
      viewport: { width: 1280, height: 720 }, scroll: { x: 0, y: 0 },
      textLength: 17, textSample: 'Mock Visible Text', headings: ['Mock heading'],
    };
    if (code.includes('innerText')) return 'Mock Visible Text';
    if (code.includes('useTabStore')) {
      if (code.includes('const serialize')) {
        const tab = {
          id: 'test-active-tab-id', kind: 'web', page: null,
          url: mockUrl, title: 'Test Page Title',
          loading: false, incognito: false, workspaceId: 'personal'
        };
        return { activeTab: tab, tabs: [tab] };
      }
      if (code.includes('activeId')) {
        return {
          id: 'test-active-tab-id',
          kind: 'web',
          page: null,
          url: mockUrl,
          title: 'Test Page Title',
          loading: false,
          incognito: false,
          workspaceId: 'personal'
        };
      }
      return [
        {
          id: 'test-active-tab-id',
          kind: 'web',
          page: null,
          url: mockUrl,
          title: 'Test Page Title',
          loading: false,
          incognito: false,
          workspaceId: 'personal'
        }
      ];
    }
    if (code.includes('useHistoryStore')) {
      return [{ url: 'https://example.com/history', title: 'History Item', timestamp: Date.now() }];
    }
    if (code.includes('useBookmarksStore')) {
      return [{ id: 'b1', url: 'https://example.com/bookmark', title: 'Bookmark Item' }];
    }
    if (code.includes('useDownloadsStore')) {
      return [{ id: 'd1', name: 'test.zip', state: 'completed' }];
    }
    if (code.includes('isAccessible')) {
      return {
        id: 'root',
        tagName: 'document',
        role: 'document',
        label: 'Test Page Title',
        children: [
          {
            id: 'vstr-el-0',
            tagName: 'button',
            role: 'button',
            label: 'Click Me',
            bounds: { x: 10, y: 10, width: 50, height: 20 },
            children: []
          }
        ]
      };
    }
    if (code.includes('reacquire')) {
      return {
        id: 'vstr-el-0',
        tagName: 'button',
        text: 'Click Me',
        bounds: { x: 12, y: 12, width: 50, height: 20 }
      };
    }
    if (code.includes('query(')) {
      return [
        {
          id: 'vstr-el-0',
          tagName: 'button',
          text: 'Click Me',
          role: 'button',
          placeholder: '',
          value: '',
          checked: false,
          disabled: false,
          bounds: { x: 10, y: 10, width: 50, height: 20 },
          fingerprint: {
            tagName: 'button',
            id: '',
            className: '',
            xpath: '/html/body/button[1]',
            text: 'Click Me',
            role: 'button',
            placeholder: '',
            parentTagName: 'body',
            attributes: {}
          }
        }
      ];
    }
    if (code.includes('getBoundingClientRect()')) {
      return { width: 100, height: 50 };
    }
    if (code.includes('window.__vastraElements?.get')) {
      if (code.includes('click()')) return { ok: true };
      if (code.includes('value =')) return { ok: true };
      if (code.includes('rect.width > 0')) return true;
      return { ok: true };
    }
    return { ok: true };
  },
  sendInputEvent: () => {}
};

const mockWindowInstance = {
  id: 123,
  isDestroyed: () => false,
  __incognitoOnly: false,
  getTitle: () => 'Vastra Mock Window',
  getBounds: () => ({ x: 0, y: 0, width: 1024, height: 768 }),
  isFocused: () => true,
  isMinimized: () => false,
  isMaximized: () => false,
  close: () => {},
  minimize: () => {},
  maximize: () => {},
  restore: () => {},
  focus: () => {},
  setBounds: () => {},
  webContents: mockWebContents
};

const mockBrowserWindow = {
  getAllWindows: () => [mockWindowInstance],
  fromId: (id) => id === 123 ? mockWindowInstance : null
};

const mockApp = {
  getName: () => 'Vastra Test',
  getVersion: () => '0.2.1-test',
  getAppMetrics: () => [],
  getPath: () => process.env.TEMP || 'C:\\Windows\\Temp',
};

// Start the agent server on a random port
const port = 19190 + Math.floor(Math.random() * 500);
const token = 'test-api-token-xyz-123';

let createdWindowCalled = false;
let createdWindowCalls = 0;
const mockCreateWindow = () => { createdWindowCalled = true; createdWindowCalls += 1; };
let paused = false;
const mockAgentControls = {
  normalizeOrigin(value) { try { return new URL(value).origin; } catch { return ''; } },
  publicState() { return { paused, pauseReason: paused ? 'Test takeover' : '', defaults: { read: 'allow', interact: 'allow', sensitive: 'ask' }, sites: [] }; },
  decision(origin, scope) { return { origin, scope, decision: scope === 'sensitive' ? 'ask' : 'allow' }; },
  setPaused(value) { paused = !!value; return this.publicState(); },
  setPermission() { return this.publicState(); },
  resetSite() { return this.publicState(); },
};

const agentServer = createAgentServer({
  log: mockLog,
  allManagers: mockAllManagers,
  viewForId: mockViewForId,
  BrowserWindow: mockBrowserWindow,
  app: mockApp,
  createWindow: mockCreateWindow,
  agentControls: mockAgentControls,
});

async function postAction(command, args = {}, approvalId) {
  const res = await fetch(`http://localhost:${port}/api/v1/action`, {
    method: 'POST',
    headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ command, args, ...(approvalId ? { approvalId } : {}) })
  });
  return { res, body: await res.json() };
}

async function approveAndRetry(command, args = {}) {
  const first = await postAction(command, args);
  assert.equal(first.res.status, 400);
  assert.equal(first.body.code, 'APPROVAL_REQUIRED');
  assert.ok(first.body.approval?.id);
  agentServer.resolveApproval(first.body.approval.id, 'approve');
  return postAction(command, args, first.body.approval.id);
}

// Setup mock tab
mockTabs.set('test-active-tab-id', {
  webContents: mockWebContents,
  loading: false,
  __incognito: false,
  workspaceId: 'personal'
});

test('Agent API Server Life Cycle & Commands', async (t) => {
  // Start server
  agentServer.configure({ enabled: true, port, token });

  // Wait a moment for server to start
  await new Promise(resolve => setTimeout(resolve, 100));

  await t.test('rejects request without token', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/observe`);
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.match(body.error, /Unauthorized/);
  });

  await t.test('rejects request with incorrect token', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/observe`, {
      headers: { 'X-Vastra-Token': 'wrong-token' }
    });
    assert.equal(res.status, 401);
  });

  await t.test('rejects hostile web origins even when they know the token', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/observe`, {
      headers: { 'X-Vastra-Token': token, 'Origin': 'https://evil.example' }
    });
    const body = await res.json();
    assert.equal(res.status, 403);
    assert.equal(body.code, 'ORIGIN_NOT_ALLOWED');
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });

  await t.test('allows authenticated loopback web tools with exact CORS origin', async () => {
    const origin = 'http://localhost:4173';
    const res = await fetch(`http://localhost:${port}/api/v1/observe`, {
      headers: { 'X-Vastra-Token': token, 'Origin': origin }
    });
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    assert.equal(res.headers.get('access-control-allow-origin'), origin);
    assert.equal(res.headers.get('vary'), 'Origin');
  });

  await t.test('accepts GET /api/v1/observe with Bearer token', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/observe`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const body = await res.json();
    assert.equal(res.status, 200, body.error || 'observe should succeed');
    assert.equal(body.ok, true);
    assert.ok(body.result.activeTab);
    assert.equal(body.result.activeTab.id, 'test-active-tab-id');
    assert.equal(body.result.snapshot, 'data:image/png;base64,bW9ja1NuYXBzaG90RGF0YQ==');
  });

  await t.test('publishes an AI-friendly versioned session contract', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/session`, {
      headers: { 'X-Vastra-Token': token }
    });
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    assert.equal(body.ok, true);
    assert.equal(body.result.contract.name, 'vastra-agent');
    assert.equal(body.result.contract.version, 4);
    assert.deepEqual(body.result.contract.compatibleVersions, [3, 4]);
    assert.equal(body.result.features.typedResults, true);
    assert.equal(body.result.features.idempotencyKeys, true);
    assert.equal(body.result.features.backgroundTabs, true);
    assert.equal(body.result.features.snapshotIds, true);
    assert.equal(body.result.capabilities.commands, 536);
  });

  await t.test('can observe a specifically requested stable tab', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/observe?id=test-active-tab-id&detail=fast&screenshot=false`, {
      headers: { 'X-Vastra-Token': token }
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.result.activeTab.id, 'test-active-tab-id');
    assert.equal(body.result.uiActiveTab.id, 'test-active-tab-id');
    assert.ok(body.result.snapshotId);
  });

  await t.test('reports Google automated-traffic pages as a captcha handoff', async () => {
    const originalUrl = mockUrl;
    mockUrl = 'https://www.google.com/sorry/index?continue=search';
    try {
      const res = await fetch(`http://localhost:${port}/api/v1/observe?id=test-active-tab-id&detail=fast&screenshot=false`, {
        headers: { 'X-Vastra-Token': token }
      });
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.ok, true);
      assert.ok(body.result.obstacles.some((item) => item.kind === 'captcha' && item.severity === 'handoff'));
    } finally {
      mockUrl = originalUrl;
    }
  });

  await t.test('rejects mutations based on a stale observation snapshot', async () => {
    const observe = async () => {
      const res = await fetch(`http://localhost:${port}/api/v1/observe?id=test-active-tab-id&detail=fast&screenshot=false`, {
        headers: { 'X-Vastra-Token': token }
      });
      return (await res.json()).result.snapshotId;
    };
    const stale = await observe();
    const latest = await observe();
    assert.notEqual(stale, latest);
    const { res, body } = await postAction('interaction.click', {
      id: 'test-active-tab-id', elementId: 'vstr-el-0', expectedSnapshotId: stale,
    });
    assert.equal(res.status, 400);
    assert.equal(body.code, 'STALE_SNAPSHOT');
    assert.equal(body.retryable, true);
    assert.match(body.error, new RegExp(latest));
    assert.ok(body.suggestions.some((item) => /observe/i.test(item)));
  });

  await t.test('executes browser.get_state action', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: {
        'X-Vastra-Token': token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        command: 'browser.get_state'
      })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.result.name, 'Vastra Test');
    assert.equal(body.result.version, '0.2.1-test');
  });

  await t.test('executes window.* actions', async () => {
    // window.list
    let res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'window.list' })
    });
    let body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.result[0].id, 123);
    assert.equal(body.result[0].title, 'Vastra Mock Window');

    // window.create
    res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'window.create' })
    });
    body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(createdWindowCalled, true);

    // window.minimize
    res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'window.minimize', args: { id: 123 } })
    });
    body = await res.json();
    assert.equal(body.ok, true);
  });

  await t.test('idempotency prevents a lost acknowledgement from duplicating a mutation', async () => {
    const before = createdWindowCalls;
    const key = 'test-window-create-once';
    const invoke = () => fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'window.create', idempotencyKey: key, attempt: 1 })
    });
    const first = await invoke();
    const firstBody = await first.json();
    assert.equal(first.status, 200, JSON.stringify(firstBody));
    assert.equal(firstBody.contract.version, 4);
    assert.equal(firstBody.idempotencyKey, key);
    const replay = await invoke();
    const replayBody = await replay.json();
    assert.equal(replay.status, 200, JSON.stringify(replayBody));
    assert.equal(replayBody.replayed, true);
    assert.equal(createdWindowCalls, before + 1);
  });

  await t.test('an idempotency key cannot be reused for a different action', async () => {
    const key = 'test-idempotency-conflict';
    await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'window.create', idempotencyKey: key })
    });
    const conflict = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'window.minimize', args: { id: 123 }, idempotencyKey: key })
    });
    const body = await conflict.json();
    assert.equal(conflict.status, 409, JSON.stringify(body));
    assert.equal(body.errorCode, 'idempotency_conflict');
    assert.equal(body.effect, 'none');
  });

  await t.test('executes history.* actions', async () => {
    // history.list
    let res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'history.list' })
    });
    let body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.result[0].url, 'https://example.com/history');

    // history.add
    res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'history.add', args: { url: 'https://foo.com' } })
    });
    body = await res.json();
    assert.equal(body.ok, true);
  });

  await t.test('executes bookmarks.* actions', async () => {
    // bookmarks.list
    let res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'bookmarks.list' })
    });
    let body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.result[0].id, 'b1');

    // bookmarks.add
    res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'bookmarks.add', args: { url: 'https://bookmark.com' } })
    });
    body = await res.json();
    assert.equal(body.ok, true);
  });

  await t.test('executes downloads.* actions', async () => {
    // downloads.list
    let res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'downloads.list' })
    });
    let body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.result[0].id, 'd1');
  });

  await t.test('executes clipboard.* actions', async () => {
    let { res, body } = await approveAndRetry('clipboard.write', { text: 'test-clipboard-content' });
    assert.equal(body.ok, true);

    // clipboard.read
    res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'clipboard.read' })
    });
    body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.result.text, 'test-clipboard-content');
  });

  await t.test('executes scroll.* and touch.* actions', async () => {
    // scroll.to_element
    let res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'scroll.to_element', args: { id: 'test-active-tab-id', elementId: 'vstr-el-0' } })
    });
    let body = await res.json();
    assert.equal(body.ok, true);

    // touch.tap
    res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'touch.tap', args: { id: 'test-active-tab-id', x: 10, y: 15 } })
    });
    body = await res.json();
    assert.equal(body.ok, true);
  });

  await t.test('executes uploads.set_files action', async () => {
    const { body } = await approveAndRetry('uploads.set_files', { id: 'test-active-tab-id', elementId: 'vstr-el-0', filePaths: ['C:\\file.txt'] });
    assert.equal(body.ok, true);
  });

  await t.test('executes whatsapp.send_message action', async () => {
    mockUrl = 'https://web.whatsapp.com/';
    const { body } = await approveAndRetry('whatsapp.send_message', { id: 'test-active-tab-id', phone: '+1234567890', text: 'Hello from Vastra!' });
    assert.equal(body.ok, true);
  });

  await t.test('executes forms.autofill action', async () => {
    let res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        command: 'forms.autofill',
        args: { id: 'test-active-tab-id', values: { 'First Name': 'Test User' } }
      })
    });
    let body = await res.json();
    assert.equal(body.ok, true);
  });

  await t.test('executes batch.execute action', async () => {
    const args = { actions: [
      { command: 'clipboard.write', args: { text: 'batch-test-text' } },
      { command: 'clipboard.read', args: {} }
    ] };
    const { body } = await approveAndRetry('batch.execute', args);
    assert.equal(body.ok, true);
    assert.equal(body.result.results[1].text, 'batch-test-text');
  });

  await t.test('executes safe parallel actions and preserves per-command results', async () => {
    const { res, body } = await postAction('parallel.execute', { actions: [
      { command: 'browser.get_state', args: {} },
      { command: 'tab.list', args: {} },
    ] });
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.result.results.length, 2);
    assert.equal(body.result.results[0].command, 'browser.get_state');
    assert.equal(body.result.results[0].result.name, 'Vastra Test');
    assert.equal(Array.isArray(body.result.results[1].result), true);
  });

  await t.test('routes agent page state to the real page implementation', async () => {
    const { res, body } = await postAction('agent.get_page_state', { id: 'test-active-tab-id' });
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.result.textSample, 'Mock Visible Text');
    assert.equal(body.result.contentKind, 'article');
  });

  await t.test('discovers WebMCP honestly when a page does not expose it', async () => {
    const { res, body } = await postAction('webmcp.list_tools', { id: 'test-active-tab-id' });
    assert.equal(res.status, 200, JSON.stringify(body));
    assert.equal(body.ok, true);
    assert.equal(body.result.supported, false);
    assert.deepEqual(body.result.tools, []);
  });

  await t.test('pause blocks effects, keeps observations available, and requires human resume approval', async () => {
    const pause = await postAction('control.pause', { reason: 'Test takeover' });
    assert.equal(pause.res.status, 200);
    assert.equal(pause.body.result.paused, true);

    const blocked = await postAction('interaction.click', { id: 'test-active-tab-id', elementId: 'vstr-el-0' });
    assert.equal(blocked.res.status, 400);
    assert.equal(blocked.body.code, 'AGENT_PAUSED');

    const observed = await postAction('page.get_title', { id: 'test-active-tab-id' });
    assert.equal(observed.res.status, 200);
    assert.equal(observed.body.result, 'Test Page Title');

    const resume = await postAction('control.resume');
    assert.equal(resume.res.status, 400);
    assert.equal(resume.body.code, 'APPROVAL_REQUIRED');
    const approvalId = resume.body.approval.id;

    const poll = await fetch(`http://localhost:${port}/api/v1/approvals/${approvalId}`, { headers: { 'X-Vastra-Token': token } });
    assert.equal(poll.status, 200);
    assert.equal((await poll.json()).result.status, 'pending');

    const selfApprove = await fetch(`http://localhost:${port}/api/v1/approvals/${approvalId}`, {
      method: 'POST', headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'approve' }),
    });
    assert.equal(selfApprove.status, 405);
    assert.match((await selfApprove.json()).error, /Vastra interface/i);

    agentServer.resolveApproval(approvalId, 'approve');
    const resumed = await postAction('control.resume', {}, approvalId);
    assert.equal(resumed.res.status, 200);
    assert.equal(resumed.body.result.paused, false);
  });

  await t.test('persistent monitors are explicit, approval-gated, and manageable', async () => {
    const created = await approveAndRetry('monitor.create', {
      url: 'https://example.com/product', title: 'Example product', condition: 'price_below', target: '50000', intervalMinutes: 60,
    });
    assert.equal(created.res.status, 200, created.body.error || 'monitor.create should succeed');
    assert.ok(created.body.result.id);
    const listed = await postAction('monitor.list');
    assert.equal(listed.res.status, 200);
    assert.ok(listed.body.result.some((item) => item.id === created.body.result.id));
    const paused = await postAction('monitor.pause', { id: created.body.result.id });
    assert.equal(paused.body.result.active, false);
    const removed = await approveAndRetry('monitor.delete', { id: created.body.result.id });
    assert.equal(removed.body.result, true);
  });

  await t.test('persistent monitors reject private network and credential URLs', async () => {
    for (const url of ['http://127.0.0.1/admin', 'http://192.168.1.1/', 'https://user:secret@example.com/']) {
      const first = await postAction('monitor.create', { url, condition: 'change' });
      assert.equal(first.body.code, 'APPROVAL_REQUIRED');
      agentServer.resolveApproval(first.body.approval.id, 'approve');
      const rejected = await postAction('monitor.create', { url, condition: 'change' }, first.body.approval.id);
      assert.equal(rejected.res.status, 400);
      assert.match(rejected.body.error, /public web pages/i);
    }
  });

  await t.test('returns JSON-serializable compact action history', async () => {
    const { res, body } = await postAction('action.recent', { limit: 50 });
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(Array.isArray(body.result), true);
    assert.doesNotThrow(() => JSON.stringify(body.result));
    assert.equal(body.result.every((trace) => trace && typeof trace.action_id === 'string'), true);
  });

  await t.test('parallel groups cannot bypass nested approval policy', async () => {
    const { res, body } = await postAction('parallel.execute', { actions: [
      { command: 'clipboard.write', args: { text: 'must-not-write-without-approval' } },
      { command: 'browser.get_state', args: {} },
    ] }, 'unrelated-outer-approval');
    assert.equal(res.status, 400);
    assert.equal(body.ok, false);
    assert.equal(body.code, 'APPROVAL_REQUIRED');
    assert.equal(body.approval.command, 'clipboard.write');
    assert.notEqual(mockElectron.clipboard.text, 'must-not-write-without-approval');
  });

  await t.test('rejects unimplemented namespaces instead of fabricating success', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/action`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'vision.click_magic_button', args: {} })
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.ok, false);
    assert.equal(body.code, 'UNSUPPORTED_COMMAND');
    assert.match(body.error, /Unsupported namespace API/);
  });

  await t.test('propagates failures from batch requests', async () => {
    const res = await fetch(`http://localhost:${port}/api/v1/batch`, {
      method: 'POST',
      headers: { 'X-Vastra-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ actions: [{ command: 'vision.not_real', args: {} }] })
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.ok, false);
    assert.match(body.error, /Unsupported namespace API/);
  });

  // Stop server
  agentServer.stop();
});
