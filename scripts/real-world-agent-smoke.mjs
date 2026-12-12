import assert from 'node:assert/strict';
import fs from 'node:fs';

const baseUrl = process.env.VASTRA_SMOKE_BASE_URL || 'http://127.0.0.1:9196/api/v1';
const token = process.env.VASTRA_SMOKE_TOKEN || 'vastra-realworld';
const expectedVersion = process.env.VASTRA_SMOKE_EXPECTED_VERSION
  || JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
const results = [];
const progressLog = process.env.VASTRA_SMOKE_LOG || '';

function report(message, error = false) {
  const line = `[${new Date().toISOString()}] ${message}`;
  if (progressLog) fs.appendFileSync(progressLog, `${line}\n`);
  (error ? console.error : console.log)(message);
}

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, { headers, ...options });
  let body;
  try { body = await response.json(); } catch { body = { error: await response.text() }; }
  return { status: response.status, body };
}

async function action(command, args = {}) {
  const started = performance.now();
  const response = await request('/action', { method: 'POST', body: JSON.stringify({ command, args }) });
  return { command, args, ms: Number((performance.now() - started).toFixed(1)), ...response };
}

async function check(name, command, args = {}, validate = (value) => value !== undefined) {
  try {
    const response = await action(command, args);
    assert.equal(response.status, 200, response.body?.error || `${command} returned HTTP ${response.status}`);
    assert.equal(response.body?.ok, true, response.body?.error || `${command} failed`);
    assert.equal(validate(response.body.result), true, `${command} returned an unexpected result`);
    results.push({ name, command, status: 'pass', ms: response.ms });
    report(`PASS ${name} (${response.ms} ms)`);
    return response.body.result;
  } catch (error) {
    results.push({ name, command, status: 'fail', error: error.message });
    report(`FAIL ${name}: ${error.message}`, true);
    return undefined;
  }
}

async function approvalCheck(name, command, args = {}) {
  try {
    const response = await action(command, args);
    assert.equal(response.status, 400, `${command} should stop at approval`);
    assert.equal(response.body?.code, 'APPROVAL_REQUIRED', `${command} did not return APPROVAL_REQUIRED`);
    assert.equal(response.body?.approval?.command, command);
    results.push({ name, command, status: 'pass', approval: true, ms: response.ms });
    report(`PASS ${name} (approval enforced)`);
    return response.body.approval;
  } catch (error) {
    results.push({ name, command, status: 'fail', error: error.message });
    report(`FAIL ${name}: ${error.message}`, true);
    return undefined;
  }
}

async function openSite(name, url) {
  const opened = await check(`${name}: open`, 'task.open', { url, newTab: true }, (value) => !!value?.id);
  if (!opened?.id) return null;
  await check(`${name}: wait for load`, 'wait.for_load', { id: opened.id, timeout: 30000 }, (value) => value === true);
  return opened.id;
}

async function main() {
  if (progressLog) fs.writeFileSync(progressLog, '');
  const capabilities = await request('/capabilities');
  assert.equal(capabilities.status, 200, 'Agent API did not become ready');
  assert.equal(capabilities.body?.result?.totals?.commands, 513);
  report(`Vastra ${capabilities.body.result.totals.commands} commands / ${capabilities.body.result.totals.namespaces} namespaces`);

  const notepadId = await openSite('Notepad', 'https://webnotepad.github.io/');
  const docsId = await openSite('Google Docs', 'https://docs.google.com/document/u/0/');
  const sourceId = await openSite('W3C research source', 'https://www.w3.org/WAI/fundamentals/accessibility-intro/');
  const youtubeId = await openSite('YouTube video', 'https://www.youtube.com/watch?v=-Y-PWTOMsxk');
  let searchFallbackUsed = false;
  const searchOpened = await check('Research: Google search', 'task.search', { query: 'W3C web accessibility introduction' }, (value) => !!value?.id);
  const searchId = searchOpened?.id || null;
  if (searchId) {
    await check('Research: wait for results', 'wait.for_load', { id: searchId, timeout: 30000 }, (value) => value === true);
    const searchState = await action('tab.get_state', { id: searchId });
    if (String(searchState.body?.result?.url || '').includes('google.com/sorry/')) {
      searchFallbackUsed = true;
      report('INFO Google returned an automated-traffic challenge; continuing the same search through Bing.');
      const fallback = await action('navigation.go', { id: searchId, url: 'https://www.bing.com/search?q=W3C%20web%20accessibility%20introduction' });
      assert.equal(fallback.status, 200, fallback.body?.error || 'Search fallback navigation failed');
      assert.equal(fallback.body?.ok, true, fallback.body?.error || 'Search fallback navigation failed');
      const loaded = await action('wait.for_load', { id: searchId, timeout: 30000 });
      assert.equal(loaded.body?.ok, true, loaded.body?.error || 'Search fallback did not load');
    }
  }
  assert.ok(notepadId && docsId && sourceId && youtubeId && searchId, 'One or more real sites did not open');

  await check('Browser: state', 'browser.get_state', {}, (value) => value?.version === expectedVersion);
  await check('Browser: version', 'browser.get_version', {}, (value) => value === expectedVersion);
  await check('Browser: engine', 'browser.get_engine_version', {}, (value) => typeof value === 'string');
  await check('Browser: features', 'browser.get_features', {}, (value) => Array.isArray(value) || typeof value === 'object');
  await check('Browser: processes', 'browser.get_processes', {}, Array.isArray);
  await check('Window: list', 'window.list', {}, (value) => Array.isArray(value) && value.length > 0);
  await check('Window: state', 'window.get_state', {}, (value) => typeof value?.id === 'number');
  await check('Window: bounds', 'window.get_bounds', {}, (value) => value?.width > 0 && value?.height > 0);

  const tabs = await check('Tabs: list', 'tab.list', {}, (value) => Array.isArray(value) && value.length >= 6);
  await check('Tabs: activate source', 'tab.activate', { id: sourceId }, (value) => value === true);
  await check('Tabs: source state', 'tab.get_state', { id: sourceId }, (value) => value?.url?.includes('w3.org'));
  await check('Tabs: source title', 'tab.get_title', { id: sourceId }, (value) => String(value).includes('Accessibility'));
  await check('Tabs: pin', 'tab.pin', { id: sourceId }, (value) => value === true);
  await check('Tabs: unpin', 'tab.unpin', { id: sourceId }, (value) => value === true);
  await check('Tabs: mute', 'tab.mute', { id: youtubeId }, (value) => value === true);
  await check('Tabs: unmute', 'tab.unmute', { id: youtubeId }, (value) => value === true);

  await check('Navigation: current URL', 'navigation.get_current_url', { id: sourceId }, (value) => String(value).includes('w3.org'));
  await check('Navigation: state', 'navigation.get_navigation_state', { id: sourceId }, (value) => value?.loading === false);
  await check('Navigation: wait for URL', 'navigation.wait_for_url', { id: sourceId, url: 'accessibility-intro', timeout: 5000 }, (value) => String(value).includes('accessibility-intro'));
  await check('Navigation: wait for domain', 'navigation.wait_for_domain', { id: sourceId, domain: 'w3.org', timeout: 5000 }, (value) => String(value).includes('w3.org'));

  await check('History: list', 'history.list', {}, Array.isArray);
  await check('History: search', 'history.search', { query: 'w3.org' }, Array.isArray);
  await check('Bookmarks: add source', 'bookmarks.add', { url: 'https://www.w3.org/WAI/fundamentals/accessibility-intro/', title: 'W3C Accessibility QA' }, (value) => value === true);
  await check('Bookmarks: search source', 'bookmarks.search', { query: 'Accessibility QA' }, (value) => Array.isArray(value) && value.length > 0);

  const pageReads = [
    ['Page: state', 'page.get_state'], ['Page: visible text', 'page.get_visible_text'], ['Page: metadata', 'page.get_metadata'],
    ['Page: links', 'page.get_links'], ['Page: images', 'page.get_images'], ['Page: headings', 'page.get_headings'],
    ['Page: interactive elements', 'page.get_interactive_elements'], ['Page: dimensions', 'page.get_dimensions'],
    ['Page: viewport', 'page.get_viewport'], ['Page: load state', 'page.get_load_state'], ['Page: security', 'page.get_security_state'],
    ['Page: resources', 'page.get_resources'],
  ];
  for (const [name, command] of pageReads) await check(name, command, { id: sourceId });

  await check('Accessibility: snapshot', 'accessibility.get_snapshot', { id: sourceId }, (value) => value != null);
  await check('Accessibility: interactive nodes', 'accessibility.get_interactive_nodes', { id: sourceId }, Array.isArray);
  await check('Accessibility: headings', 'accessibility.get_headings', { id: sourceId }, (value) => Array.isArray(value) && value.length > 0);
  await check('Accessibility: find heading role', 'accessibility.find_by_role', { id: sourceId, query: 'heading' }, Array.isArray);

  const heading = await check('Locator: heading by CSS', 'locator.by_css', { id: sourceId, selector: 'h1' }, (value) => Array.isArray(value) && !!value[0]?.id);
  const headingId = heading?.[0]?.id;
  await check('Locator: heading by role', 'locator.by_role', { id: sourceId, selector: 'heading' }, (value) => Array.isArray(value) && value.length > 0);
  await check('Locator: text', 'locator.by_text', { id: sourceId, selector: 'Introduction to Web Accessibility' }, Array.isArray);
  await check('Locator: exists', 'locator.exists', { id: sourceId, selector: 'h1' }, (value) => value === true);
  if (headingId) {
    await check('Element: text', 'element.get_text', { id: sourceId, elementId: headingId }, (value) => String(value).includes('Accessibility'));
    await check('Element: visible', 'element.is_visible', { id: sourceId, elementId: headingId }, (value) => value === true);
    await check('Element: bounds', 'element.get_bounds', { id: sourceId, elementId: headingId }, (value) => value?.width > 0);
    await check('Element: fingerprint', 'element.fingerprint', { id: sourceId, elementId: headingId }, (value) => value?.tagName === 'h1');
    await check('Element: highlight', 'element.highlight', { id: sourceId, elementId: headingId }, (value) => value === true);
    await check('Element memory: get', 'element_memory.get', { elementId: headingId }, (value) => value?.tagName === 'h1');
    await check('Element memory: search', 'element_memory.search', { query: 'accessibility' }, Array.isArray);
    await check('Mouse: move to heading', 'mouse.move_to_element', { id: sourceId, elementId: headingId }, (value) => value === true || value?.moved === true);
    await check('Screenshot: element', 'screenshot.capture_element', { id: sourceId, elementId: headingId }, (value) => String(value).startsWith('data:image/'));
  }

  await check('Scroll: position', 'scroll.get_position', { id: sourceId }, (value) => Number.isFinite(value?.y));
  await check('Scroll: down', 'scroll.down', { id: sourceId }, (value) => value === true);
  await check('Scroll: up', 'scroll.up', { id: sourceId }, (value) => value === true);
  await check('Scroll: bottom', 'scroll.to_bottom', { id: sourceId }, (value) => value === true);
  await check('Scroll: top', 'scroll.to_top', { id: sourceId }, (value) => value === true);
  await check('Touch: swipe', 'touch.swipe', { id: sourceId, x: 600, y: 600, endX: 600, endY: 300, duration: 250 }, (value) => value === true || typeof value === 'object');

  const noteEditor = await check('Notepad: find content editor by label', 'locator.by_label', { id: notepadId, selector: 'Note content' }, (value) => !!value?.[0]?.id);
  const noteEditorId = noteEditor?.[0]?.id;
  const noteText = `Vastra real-world smoke ${Date.now()}`;
  if (noteEditorId) {
    await check('Notepad: focus editor', 'interaction.focus', { id: notepadId, elementId: noteEditorId }, (value) => value === true);
    await check('Notepad: replace content', 'interaction.fill', { id: notepadId, elementId: noteEditorId, text: noteText }, (value) => value?.typed === noteText.length);
    await new Promise((resolve) => setTimeout(resolve, 1800));
    await check('Notepad: content saved locally', 'storage.list_local', { id: notepadId }, (value) => JSON.stringify(value).includes(noteText));
    await check('Notepad: reload', 'navigation.reload', { id: notepadId }, (value) => value === true);
    await check('Notepad: wait after reload', 'wait.for_load', { id: notepadId, timeout: 20000 }, (value) => value === true);
    await check('Notepad: reacquire after reload', 'recovery.reacquire_element', { id: notepadId, elementId: noteEditorId }, (value) => !!value?.id);
    await check('Notepad: persisted text', 'assert.text_contains', { id: notepadId, text: noteText }, (value) => value === true);
  }

  await check('Forms: list Google sign-in forms', 'forms.list', { id: docsId }, Array.isArray);
  await check('Forms: Google sign-in fields', 'forms.get_fields', { id: docsId }, (value) => Array.isArray(value) && value.some((field) => field.name === 'identifier'));
  await check('Forms: required fields', 'forms.get_required_fields', { id: docsId }, Array.isArray);
  await check('Forms: validate without submit', 'forms.validate', { id: docsId }, (value) => typeof value?.valid === 'boolean');
  await check('Forms: errors', 'forms.get_errors', { id: docsId }, Array.isArray);

  await check('Screenshot: viewport', 'screenshot.capture_viewport', { id: sourceId }, (value) => String(value).startsWith('data:image/'));
  await check('Downloads: list', 'downloads.list', {}, Array.isArray);
  await check('Credentials: empty isolated vault', 'credentials.list', {}, Array.isArray);
  await check('Credentials: autofill state', 'credentials.get_autofill_state', {}, (value) => typeof value === 'object');
  await check('Console: errors', 'console.get_errors', { id: sourceId }, Array.isArray);
  await check('Console: warnings', 'console.get_warnings', { id: sourceId }, Array.isArray);
  await check('Console: count', 'console.get_count', { id: sourceId }, (value) => typeof value === 'number' || typeof value === 'object');

  const performanceReads = ['performance.get_metrics', 'performance.get_navigation_timing', 'performance.get_resource_timing', 'performance.get_memory'];
  for (const command of performanceReads) await check(`Performance: ${command.split('.').at(-1)}`, command, { id: sourceId });
  await check('DevTools: open', 'devtools.open', { id: sourceId }, (value) => value === true);
  await check('DevTools: close', 'devtools.close', { id: sourceId }, (value) => value === true);

  await check('Media: list YouTube video', 'media.list', { id: youtubeId }, (value) => Array.isArray(value) && value.length > 0);
  await check('Media: state', 'media.get_state', { id: youtubeId, index: 0 }, (value) => typeof value?.paused === 'boolean');
  await check('Media: pause', 'media.pause', { id: youtubeId, index: 0 }, (value) => value?.paused === true);
  await check('Media: seek', 'media.seek', { id: youtubeId, index: 0, time: 2 }, (value) => value?.currentTime >= 1.5);
  await check('Media: mute', 'media.mute', { id: youtubeId, index: 0 }, (value) => value?.muted === true);
  await check('Media: unmute', 'media.unmute', { id: youtubeId, index: 0 }, (value) => value?.muted === false);
  await check('Media: volume', 'media.set_volume', { id: youtubeId, index: 0, volume: 0.25 }, (value) => value?.volume === 0.25);

  const securityReads = ['security.get_state', 'security.get_origin', 'security.is_secure', 'security.get_warnings', 'security.get_connection'];
  for (const command of securityReads) await check(`Security: ${command.split('.').at(-1)}`, command, { id: sourceId });
  await check('Wait: text', 'wait.for_text', { id: sourceId, text: 'Introduction to Web Accessibility', timeout: 5000 }, (value) => value === true);
  await check('Wait: element', 'wait.for_element_visible', { id: sourceId, selector: 'h1', timeout: 5000 }, (value) => value === true || !!value);
  await check('Wait: network idle', 'wait.for_network_idle', { id: sourceId, timeout: 10000 }, (value) => value === true);
  await check('Assert: page loaded', 'assert.page_loaded', { id: sourceId }, (value) => value === true);
  await check('Assert: title', 'assert.title_equals', { id: sourceId, title: 'Introduction to Web Accessibility | Web Accessibility Initiative (WAI) | W3C' }, (value) => value === true);
  await check('Assert: URL', 'assert.url_contains', { id: sourceId, url: 'w3.org/WAI' }, (value) => value === true);
  await check('Assert: element', 'assert.element_exists', { id: sourceId, selector: 'h1' }, (value) => value === true);

  await check('Task: extract article text', 'task.extract', { id: sourceId }, (value) => String(value).includes('Accessibility'));
  await check('Task: extract links', 'task.extract_links', { id: sourceId }, (value) => Array.isArray(value) && value.length > 0);
  await check('Task: verify source text', 'task.verify', { id: sourceId, text: 'Making the Web Accessible' }, (value) => value === true);
  await check('Extract: article', 'extract.article', { id: sourceId }, (value) => String(value?.text).includes('Accessibility'));
  await check('Extract: metadata', 'extract.metadata', { id: sourceId }, (value) => String(value?.title).includes('Accessibility'));
  await check('Extract: links', 'extract.links', { id: sourceId }, (value) => Array.isArray(value) && value.length > 0);
  await check('Extract: JSON-LD', 'extract.json_ld', { id: sourceId }, Array.isArray);

  const isW3cResult = (item) => /(?:^|\W)w3\.org(?:\W|$)/i.test(JSON.stringify(item || {}));
  const rankedResults = await check('Search: ranked organic results', 'extract.search_results', { id: searchId }, (value) => Array.isArray(value)
    && value.some((item) => isW3cResult(item) && item.sponsored === false)
    && (searchFallbackUsed || (value[0]?.source === 'w3.org' && value[0].sponsored === false)));
  const w3cResultIndex = Math.max(0, rankedResults?.findIndex((item) => isW3cResult(item)) ?? 0);
  await check('Search: first authoritative result', 'search.get_result', { id: searchId, index: w3cResultIndex }, (value) => isW3cResult(value) && value.sponsored === false);
  assert.ok(rankedResults?.some(isW3cResult), 'Research results did not contain W3C');

  await check('Web API: local storage', 'webapi.get_local_storage', { id: notepadId });
  await check('Web API: session storage', 'webapi.get_session_storage', { id: notepadId });
  await check('Web API: service workers', 'webapi.get_service_workers', { id: sourceId });
  await check('Web API: Cache Storage', 'webapi.get_cache_storage', { id: sourceId });

  const diagnosticCommands = ['diagnostics.health', 'diagnostics.check_browser', 'diagnostics.check_page', 'diagnostics.check_renderer', 'diagnostics.check_agent_connection', 'diagnostics.get_errors', 'diagnostics.get_warnings'];
  for (const command of diagnosticCommands) await check(`Diagnostics: ${command.split('.').at(-1)}`, command, { id: sourceId });
  await check('Recovery: accessibility path', 'recovery.switch_to_accessibility', { id: sourceId });
  await check('Recovery: DOM path', 'recovery.switch_to_dom', { id: sourceId });
  const observation = await check('Agent: observe', 'agent.observe', { id: sourceId, screenshot: false, detail: 'fast' }, (value) => !!value?.snapshotId);
  await check('Agent: capabilities', 'agent.get_capabilities', {}, (value) => value?.totals?.commands === 513);
  await check('Agent: page state', 'agent.get_page_state', { id: sourceId });
  await check('Agent: context', 'agent.get_context', { id: sourceId });
  if (observation?.snapshotId) {
    await check('Snapshot: get', 'snapshot.get', { snapshotId: observation.snapshotId }, (value) => value?.snapshotId === observation.snapshotId);
    await check('Snapshot: version', 'snapshot.get_version', { snapshotId: observation.snapshotId }, (value) => value > 0);
  }

  const contextCommands = ['context.get_page', 'context.get_tab', 'context.get_visible_elements', 'context.get_focus', 'context.get_selection', 'context.get_navigation', 'context.get_downloads'];
  for (const command of contextCommands) await check(`Context: ${command.split('.').at(-1)}`, command, { id: sourceId });
  await check('Actions: recent', 'action.recent', {}, Array.isArray);
  await check('Actions: list', 'action.list', {}, Array.isArray);
  await check('Batch: sequential safe reads', 'batch.execute', { actions: [{ command: 'browser.get_state', args: {} }, { command: 'tab.list', args: {} }] }, (value) => Array.isArray(value?.results));
  await check('Parallel: independent safe reads', 'parallel.execute', { actions: [{ command: 'page.get_title', args: { id: sourceId } }, { command: 'page.get_url', args: { id: sourceId } }, { command: 'page.get_metadata', args: { id: sourceId } }, { command: 'diagnostics.check_page', args: { id: sourceId } }] }, (value) => value?.results?.length === 4);
  await check('Semantic: find content', 'semantic.find_content', { id: sourceId, query: 'Making the Web Accessible' }, Array.isArray);
  await check('Semantic: find navigation', 'semantic.find_navigation', { id: sourceId, query: 'navigation' }, Array.isArray);

  await approvalCheck('Approval: form submission', 'forms.submit', { id: docsId, selector: 'form' });
  await approvalCheck('Approval: upload chooser', 'uploads.select_file', { id: notepadId });
  await approvalCheck('Approval: download start', 'downloads.start', { url: 'https://example.com/test.txt' });
  await approvalCheck('Approval: storage write', 'storage.set_local', { id: notepadId, key: 'vastra-qa', value: 'blocked-without-approval' });
  await approvalCheck('Approval: cookie read', 'cookies.list', { id: sourceId });
  await approvalCheck('Approval: JavaScript evaluation', 'javascript.evaluate', { id: sourceId, expression: 'document.title' });
  await approvalCheck('Approval: external navigation', 'navigation.open_external', { url: 'https://example.com/' });
  await approvalCheck('Approval: WhatsApp message', 'whatsapp.send_message', { contact: 'Nobody', message: 'This must never send' });
  await check('Approvals: pending list', 'approval.get_pending', {}, (value) => Array.isArray(value) && value.length >= 8);

  const failed = results.filter((item) => item.status === 'fail');
  const namespaces = new Set(results.map((item) => item.command.split('.')[0]));
  report(`SUMMARY ${results.length - failed.length}/${results.length} checks passed across ${namespaces.size} namespaces.`);
  if (failed.length) {
    report(JSON.stringify(failed, null, 2), true);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  report(error.stack || error, true);
  process.exitCode = 1;
});
