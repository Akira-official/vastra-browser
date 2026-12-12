'use strict';

const crypto = require('node:crypto');

const CONTRACT_NAME = 'vastra-agent';
const CONTRACT_VERSION = 4;
const MIN_COMPATIBLE_VERSION = 3;

const EFFECT = Object.freeze({
  NONE: 'none',
  OBSERVED: 'observed',
  CONFIRMED: 'confirmed',
  PARTIAL: 'partial',
  UNKNOWN: 'unknown',
});

const RETRY_POLICY = Object.freeze({
  AUTOMATIC: 'automatic',
  VERIFY_FIRST: 'verify_first',
  HUMAN: 'human',
  NEVER: 'never',
});

const ERROR = Object.freeze({
  TARGET_NOT_FOUND: 'target_not_found',
  TARGET_STALE: 'target_stale',
  PAGE_NOT_READY: 'page_not_ready',
  NAVIGATION_INTERRUPTED: 'navigation_interrupted',
  NETWORK_TRANSIENT: 'network_transient',
  RATE_LIMITED: 'rate_limited',
  TIMEOUT: 'timeout',
  AUTHENTICATION_REQUIRED: 'authentication_required',
  CAPTCHA_REQUIRED: 'captcha_required',
  MFA_REQUIRED: 'mfa_required',
  APPROVAL_REQUIRED: 'approval_required',
  APPROVAL_DENIED: 'approval_denied',
  PERMISSION_DENIED: 'permission_denied',
  UNSUPPORTED_COMMAND: 'unsupported_command',
  PARTIAL_EFFECT: 'partial_effect',
  UNKNOWN_EFFECT: 'unknown_effect',
  CONNECTION_LOST: 'connection_lost',
  RENDERER_CRASHED: 'renderer_crashed',
  POLICY_DENIED: 'policy_denied',
  VALIDATION_FAILED: 'validation_failed',
  ACTION_IN_PROGRESS: 'action_in_progress',
  IDEMPOTENCY_CONFLICT: 'idempotency_conflict',
  ACTION_FAILED: 'action_failed',
});

const LEGACY_ERROR = Object.freeze({
  STALE_ELEMENT: ERROR.TARGET_STALE,
  STALE_SNAPSHOT: ERROR.TARGET_STALE,
  TAB_NOT_FOUND: ERROR.TARGET_NOT_FOUND,
  NOT_READY: ERROR.PAGE_NOT_READY,
  AGENT_PAUSED: ERROR.APPROVAL_REQUIRED,
  SITE_PERMISSION_DENIED: ERROR.PERMISSION_DENIED,
  APPROVAL_REQUIRED: ERROR.APPROVAL_REQUIRED,
  APPROVAL_DENIED: ERROR.APPROVAL_DENIED,
  APPROVAL_TIMEOUT: ERROR.APPROVAL_REQUIRED,
  UNSUPPORTED_COMMAND: ERROR.UNSUPPORTED_COMMAND,
  TIMEOUT: ERROR.TIMEOUT,
  ACTION_FAILED: ERROR.ACTION_FAILED,
});

const READ_ONLY_COMMAND = /^(?:browser\.get_|window\.(?:list|get_|capture)|tab\.(?:list|get_)|navigation\.(?:get_|wait_)|history\.(?:list|get|search)|bookmarks\.(?:list|get|search)|page\.get_|accessibility\.(?:get_|find)|locator\.(?:find|find_all|by_|first|last|nth|filter|exists|wait)|element\.(?:get|exists|is_|fingerprint|compare)|forms\.(?:list|get|find|validate)|downloads\.(?:list|get|wait|get_)|console\.get_|performance\.get_|media\.(?:list|get|get_)|security\.(?:get_|is_)|wait\.|assert\.|task\.(?:find|wait|verify|extract)|extract\.|search\.(?:find|get_|extract_)|webapi\.get_|diagnostics\.|context\.get|snapshot\.|screenshot\.|semantic\.find_|monitor\.(?:list|get|run)|webmcp\.list_tools|agent\.(?:get_|has_|observe)|approval\.(?:get|get_pending)|control\.get_state)/;

const CONSEQUENTIAL_COMMAND = /^(?:whatsapp\.send_message|forms\.submit|task\.submit_form|webmcp\.call_tool|credentials\.|uploads\.|downloads\.(?:start|save)|monitor\.(?:create|delete)|bookmarks\.(?:add|delete)|history\.delete|cookies\.(?:set|delete|clear)|storage\.(?:set|delete|clear)|clipboard\.set_|javascript\.|tab\.close|window\.close)/;

const HUMAN_ERRORS = new Set([
  ERROR.AUTHENTICATION_REQUIRED, ERROR.CAPTCHA_REQUIRED, ERROR.MFA_REQUIRED,
  ERROR.APPROVAL_REQUIRED, ERROR.APPROVAL_DENIED, ERROR.PERMISSION_DENIED,
  ERROR.POLICY_DENIED,
]);
const AUTOMATIC_ERRORS = new Set([
  ERROR.TARGET_NOT_FOUND, ERROR.TARGET_STALE, ERROR.PAGE_NOT_READY,
  ERROR.NAVIGATION_INTERRUPTED, ERROR.NETWORK_TRANSIENT, ERROR.RATE_LIMITED,
  ERROR.TIMEOUT, ERROR.CONNECTION_LOST, ERROR.RENDERER_CRASHED,
]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (['approvalId', 'expectedSnapshotId', 'snapshotId', 'attempt'].includes(key)) continue;
    out[key] = stableValue(value[key]);
  }
  return out;
}

function stableJson(value) {
  return JSON.stringify(stableValue(value));
}

function actionSignature(command, args = {}) {
  return crypto.createHash('sha256').update(stableJson({ command: String(command || ''), args })).digest('hex');
}

function createIdempotencyKey(command, args = {}, scope = '') {
  const entropy = crypto.randomUUID();
  return crypto.createHash('sha256')
    .update(stableJson({ command, args, scope, entropy }))
    .digest('hex');
}

function classifyCommand(command) {
  const name = String(command || '').trim();
  if (READ_ONLY_COMMAND.test(name)) return { kind: 'read', retryPolicy: RETRY_POLICY.AUTOMATIC };
  if (CONSEQUENTIAL_COMMAND.test(name)) return { kind: 'consequential', retryPolicy: RETRY_POLICY.VERIFY_FIRST };
  return { kind: 'mutation', retryPolicy: RETRY_POLICY.VERIFY_FIRST };
}

function normalizeErrorCode(code, message = '') {
  const raw = String(code || '').trim();
  if (LEGACY_ERROR[raw]) return LEGACY_ERROR[raw];
  const lower = raw.toLowerCase();
  if (Object.values(ERROR).includes(lower)) return lower;
  const text = `${raw} ${message}`.toLowerCase();
  if (/captcha|robot check|verify you are human/.test(text)) return ERROR.CAPTCHA_REQUIRED;
  if (/multi.?factor|\bmfa\b|one.?time code|verification code/.test(text)) return ERROR.MFA_REQUIRED;
  if (/sign.?in|log.?in|authentication/.test(text)) return ERROR.AUTHENTICATION_REQUIRED;
  if (/approval/.test(text)) return ERROR.APPROVAL_REQUIRED;
  if (/permission|access denied|site permission/.test(text)) return ERROR.PERMISSION_DENIED;
  if (/rate.?limit|too many requests|\b429\b/.test(text)) return ERROR.RATE_LIMITED;
  if (/timeout|timed out/.test(text)) return ERROR.TIMEOUT;
  if (/detached|stale|reacquire/.test(text)) return ERROR.TARGET_STALE;
  if (/element not found|tab not found|missing tab|target not found/.test(text)) return ERROR.TARGET_NOT_FOUND;
  if (/connection|socket|disconnected|unreachable/.test(text)) return ERROR.CONNECTION_LOST;
  if (/renderer.*crash|webcontents.*crash/.test(text)) return ERROR.RENDERER_CRASHED;
  if (/not ready|unavailable|page.*loading/.test(text)) return ERROR.PAGE_NOT_READY;
  if (/unsupported|unknown command|unknown namespace/.test(text)) return ERROR.UNSUPPORTED_COMMAND;
  if (/invalid|missing command|validation/.test(text)) return ERROR.VALIDATION_FAILED;
  return ERROR.ACTION_FAILED;
}

function retryPolicyFor(errorCode, command, effect = EFFECT.NONE) {
  const error = normalizeErrorCode(errorCode);
  const action = classifyCommand(command);
  if (HUMAN_ERRORS.has(error)) return RETRY_POLICY.HUMAN;
  if (error === ERROR.UNKNOWN_EFFECT || effect === EFFECT.UNKNOWN) return RETRY_POLICY.VERIFY_FIRST;
  if (error === ERROR.PARTIAL_EFFECT || effect === EFFECT.PARTIAL) return RETRY_POLICY.VERIFY_FIRST;
  if (!AUTOMATIC_ERRORS.has(error)) return RETRY_POLICY.NEVER;
  return action.kind === 'read' ? RETRY_POLICY.AUTOMATIC : RETRY_POLICY.VERIFY_FIRST;
}

function suggestedRecovery(errorCode) {
  const error = normalizeErrorCode(errorCode);
  return {
    [ERROR.TARGET_STALE]: 'reobserve_and_reacquire',
    [ERROR.TARGET_NOT_FOUND]: 'reobserve_and_change_locator',
    [ERROR.PAGE_NOT_READY]: 'wait_for_specific_condition',
    [ERROR.NAVIGATION_INTERRUPTED]: 'observe_final_navigation_state',
    [ERROR.NETWORK_TRANSIENT]: 'retry_with_backoff',
    [ERROR.RATE_LIMITED]: 'honor_retry_after_or_switch_provider',
    [ERROR.TIMEOUT]: 'inspect_effect_before_retry',
    [ERROR.CONNECTION_LOST]: 'reconnect_then_inspect_effect',
    [ERROR.RENDERER_CRASHED]: 'restore_owned_tab_from_checkpoint',
    [ERROR.AUTHENTICATION_REQUIRED]: 'handoff_to_user_for_sign_in',
    [ERROR.CAPTCHA_REQUIRED]: 'handoff_to_user_for_captcha',
    [ERROR.MFA_REQUIRED]: 'handoff_to_user_for_mfa',
    [ERROR.APPROVAL_REQUIRED]: 'wait_for_human_approval',
    [ERROR.PERMISSION_DENIED]: 'ask_user_to_change_site_permission',
    [ERROR.UNKNOWN_EFFECT]: 'inspect_external_state_do_not_repeat',
    [ERROR.PARTIAL_EFFECT]: 'verify_completed_parts_before_continuing',
    [ERROR.UNSUPPORTED_COMMAND]: 'refresh_capabilities_and_choose_supported_command',
  }[error] || 'change_strategy_or_stop_honestly';
}

function normalizeEvidence(evidence) {
  if (!evidence) return [];
  const values = Array.isArray(evidence) ? evidence : [evidence];
  return values.slice(0, 32).map((item) => {
    if (typeof item === 'string') return { kind: 'note', value: item.slice(0, 2000) };
    if (!item || typeof item !== 'object') return { kind: 'value', value: String(item).slice(0, 2000) };
    const clean = {};
    for (const key of ['kind', 'value', 'url', 'title', 'snapshotId', 'tabId', 'status', 'path', 'hash', 'at']) {
      if (item[key] !== undefined && item[key] !== null) clean[key] = item[key];
    }
    return clean;
  });
}

function baseEnvelope({ command, args = {}, backend = 'vastra', tabId = '', snapshotId = '', actionId = '', idempotencyKey = '', attempt = 1, startedAt = Date.now(), finishedAt = Date.now() } = {}) {
  const classification = classifyCommand(command);
  return {
    contract: { name: CONTRACT_NAME, version: CONTRACT_VERSION },
    actionId: actionId || `act_${crypto.randomUUID().slice(0, 12)}`,
    idempotencyKey: idempotencyKey || '',
    command: String(command || ''),
    actionKind: classification.kind,
    backend,
    tabId: String(tabId || args.id || args.tabId || ''),
    snapshotId: String(snapshotId || ''),
    attempt: Math.max(1, Number(attempt) || 1),
    startedAt,
    finishedAt,
    durationMs: Math.max(0, finishedAt - startedAt),
  };
}

function successEnvelope(options = {}) {
  const base = baseEnvelope(options);
  const result = options.result;
  const evidence = normalizeEvidence(options.evidence || result?.evidence);
  const effect = options.effect || (base.actionKind === 'read' ? EFFECT.OBSERVED : (evidence.length ? EFFECT.CONFIRMED : EFFECT.UNKNOWN));
  return {
    ok: true,
    status: 'succeeded',
    errorCode: null,
    retryable: false,
    retryPolicy: RETRY_POLICY.NEVER,
    effect,
    evidence,
    ...base,
    result,
  };
}

function failureEnvelope(options = {}) {
  const message = String(options.message || options.error?.message || options.error || 'Action failed.');
  const legacyCode = options.code || options.error?.code || '';
  const errorCode = normalizeErrorCode(legacyCode, message);
  const effect = options.effect || (classifyCommand(options.command).kind === 'read' ? EFFECT.NONE : (errorCode === ERROR.CONNECTION_LOST || errorCode === ERROR.TIMEOUT ? EFFECT.UNKNOWN : EFFECT.NONE));
  const retryPolicy = options.retryPolicy || retryPolicyFor(errorCode, options.command, effect);
  return {
    ok: false,
    status: effect === EFFECT.UNKNOWN ? 'unknown_effect' : (HUMAN_ERRORS.has(errorCode) ? 'blocked' : 'failed'),
    code: legacyCode || errorCode,
    error: message,
    message,
    errorCode,
    retryable: options.retryable !== undefined ? !!options.retryable : retryPolicy === RETRY_POLICY.AUTOMATIC,
    retryPolicy,
    effect,
    suggestedRecovery: options.suggestedRecovery || suggestedRecovery(errorCode),
    suggestions: Array.isArray(options.suggestions) ? options.suggestions : [],
    evidence: normalizeEvidence(options.evidence),
    retryAfterMs: Number(options.retryAfterMs || 0) || 0,
    ...baseEnvelope(options),
  };
}

function decideRetry({ command, errorCode, effect = EFFECT.NONE, attempt = 1, maxAttempts = 3 } = {}) {
  const policy = retryPolicyFor(errorCode, command, effect);
  if (attempt >= maxAttempts) return { retry: false, policy, reason: 'attempt_limit', recovery: suggestedRecovery(errorCode) };
  if (policy === RETRY_POLICY.AUTOMATIC) return { retry: true, policy, reason: 'safe_transient_failure', recovery: suggestedRecovery(errorCode) };
  if (policy === RETRY_POLICY.VERIFY_FIRST) return { retry: false, verifyFirst: true, policy, reason: 'effect_must_be_checked', recovery: suggestedRecovery(errorCode) };
  if (policy === RETRY_POLICY.HUMAN) return { retry: false, needsUser: true, policy, reason: 'human_boundary', recovery: suggestedRecovery(errorCode) };
  return { retry: false, policy, reason: 'non_retryable', recovery: suggestedRecovery(errorCode) };
}

module.exports = {
  CONTRACT_NAME,
  CONTRACT_VERSION,
  MIN_COMPATIBLE_VERSION,
  EFFECT,
  ERROR,
  RETRY_POLICY,
  READ_ONLY_COMMAND,
  CONSEQUENTIAL_COMMAND,
  actionSignature,
  createIdempotencyKey,
  classifyCommand,
  normalizeErrorCode,
  normalizeEvidence,
  retryPolicyFor,
  suggestedRecovery,
  successEnvelope,
  failureEnvelope,
  decideRetry,
};
