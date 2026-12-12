const COMPLEX_INTENT = /\b(?:research|compare|across|all tabs|book|reserve|buy|purchase|checkout|send|submit|upload|download|fill (?:out|in)|apply|delete|remove|monitor|every day|every week|message|email|whatsapp)\b/i;
const CONSEQUENTIAL_INTENT = /\b(?:buy|purchase|pay|checkout|send|submit|publish|post|delete|remove|transfer|book|reserve|upload|apply|sign out|log out)\b/i;

function safeOrigin(url) {
  try {
    const parsed = new URL(String(url || ''));
    return ['http:', 'https:'].includes(parsed.protocol) && parsed.origin !== 'null' ? parsed.origin : '';
  } catch { return ''; }
}

function buildTaskPreview(goal, tabs = [], activeTabId = '', capabilities = null) {
  const text = String(goal || '').trim();
  const sharedTabs = tabs.filter((tab) => tab.kind === 'web');
  const active = tabs.find((tab) => tab.id === activeTabId) || null;
  const reasons = [];
  if (COMPLEX_INTENT.test(text)) reasons.push('This request may use several browser steps.');
  if (CONSEQUENTIAL_INTENT.test(text)) reasons.push('A consequential step may require your approval.');
  if (sharedTabs.length > 1 && /\b(?:tabs?|compare|research|sources?)\b/i.test(text)) reasons.push(`${sharedTabs.length} pages are available as context.`);
  const complex = reasons.length > 0 || text.length > 220;
  const expected = [];
  if (/\b(?:research|compare|fact[- ]?check|find|search)\b/i.test(text)) expected.push('Read or open relevant sources');
  if (/\b(?:fill|type|write|draft|form|apply)\b/i.test(text)) expected.push('Prepare information in page fields');
  if (CONSEQUENTIAL_INTENT.test(text)) expected.push('Stop for approval before the consequential action');
  expected.push('Re-observe and verify the visible result');
  return {
    complex,
    goal: text,
    reasons,
    expected: [...new Set(expected)].slice(0, 5),
    currentSite: active?.kind === 'web' ? safeOrigin(active.url) : '',
    pagesShared: sharedTabs.length,
    approvalLikely: CONSEQUENTIAL_INTENT.test(text),
    capabilitiesKnown: !!capabilities,
  };
}

function checkpointTabs(tabs = [], activeId = '') {
  return {
    createdAt: Date.now(),
    activeId,
    tabs: tabs.slice(0, 40).map((tab) => ({
      id: tab.id, kind: tab.kind, page: tab.page || null, url: tab.url || '', title: tab.title || '',
      workspaceId: tab.workspaceId || 'personal', incognito: !!tab.incognito,
    })),
  };
}

function traceSummary(trace = []) {
  return trace.slice(-80).map((item) => ({
    command: item?.action?.command || '',
    args: item?.action?.args || {},
    ok: !item?.error && !item?.blocked,
    error: item?.error || '',
  }));
}

export { buildTaskPreview, checkpointTabs, safeOrigin, traceSummary };
