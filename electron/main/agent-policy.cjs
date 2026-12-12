'use strict';

// This catalog is deliberately explicit. Agent clients must be able to learn
// the real Vastra surface without assuming that every name in a conceptual API
// document is implemented. Risk is used by both the local panel and REST API.
const COMMANDS = Object.freeze({
  browser: [
    'get_state', 'get_version', 'get_engine_version', 'get_capabilities', 'get_features',
    'get_processes', 'get_memory_usage', 'get_cpu_usage', 'enable_agent_mode',
    'disable_agent_mode', 'get_agent_mode', 'clear_cache', 'clear_cookies',
    'clear_storage', 'clear_browsing_data', 'restart', 'shutdown',
  ],
  window: [
    'list', 'get_bounds', 'get_state', 'capture', 'create', 'focus', 'minimize',
    'maximize', 'restore', 'fullscreen', 'exit_fullscreen', 'resize', 'move',
    'set_bounds', 'set_always_on_top', 'remove_always_on_top', 'set_title', 'close',
  ],
  tab: [
    'list', 'create', 'activate', 'switch', 'close', 'close_others', 'close_all',
    'duplicate', 'reload', 'stop_loading', 'move', 'reorder', 'pin', 'unpin',
    'mute', 'unmute', 'get_state', 'get_url', 'get_title', 'get_favicon', 'get_index',
  ],
  navigation: [
    'go', 'back', 'forward', 'reload', 'hard_reload', 'stop', 'wait_for_navigation',
    'wait_for_url', 'wait_for_domain', 'get_current_url', 'get_navigation_state',
    'open_in_new_tab', 'open_external', 'replace_url',
  ],
  history: ['list', 'get', 'add', 'back', 'forward', 'go', 'search', 'delete', 'delete_item', 'clear', 'get_current_position'],
  bookmarks: ['list', 'get', 'create', 'add', 'update', 'delete', 'remove', 'search', 'open'],
  page: [
    'get_snapshot', 'get_state', 'get_dom', 'get_html', 'get_text', 'get_visible_text',
    'get_title', 'get_url', 'get_metadata', 'get_description', 'get_language',
    'get_encoding', 'get_links', 'get_images', 'get_videos', 'get_audio', 'get_buttons',
    'get_inputs', 'get_forms', 'get_tables', 'get_headings', 'get_interactive_elements',
    'get_focus', 'get_selection', 'get_scroll_position', 'get_dimensions', 'get_viewport',
    'get_load_state', 'get_security_state', 'get_frames', 'get_shadow_roots',
    'get_custom_elements', 'get_scripts', 'get_stylesheets', 'get_resources',
  ],
  accessibility: [
    'get_tree', 'get_snapshot', 'get_roles', 'get_names', 'get_states', 'get_properties',
    'get_focus', 'get_focused_node', 'find', 'find_by_role', 'find_by_name',
    'find_by_description', 'get_interactive_nodes', 'get_form_controls',
    'get_landmarks', 'get_headings', 'get_links',
  ],
  locator: [
    'find', 'find_all', 'by_id', 'by_text', 'by_role', 'by_label', 'by_name',
    'by_placeholder', 'by_title', 'by_alt_text', 'by_css', 'by_xpath', 'by_attribute',
    'by_test_id', 'by_element_id', 'first', 'last', 'nth', 'filter', 'wait', 'exists',
  ],
  element: [
    'get', 'exists', 'is_visible', 'is_hidden', 'is_enabled', 'is_disabled',
    'is_editable', 'is_checked', 'is_selected', 'is_focused', 'is_required', 'is_valid',
    'get_role', 'get_name', 'get_label', 'get_text', 'get_value', 'get_attribute',
    'get_attributes', 'get_property', 'get_properties', 'get_bounds', 'get_center',
    'get_parent', 'get_children', 'get_html', 'get_path', 'scroll_into_view', 'highlight',
    'fingerprint', 'compare', 'reidentify', 'reacquire', 'click', 'type', 'clear',
  ],
  mouse: ['move', 'click', 'double_click', 'right_click', 'middle_click', 'down', 'up', 'drag', 'drag_to', 'hover', 'scroll', 'wheel', 'move_to_element', 'click_element'],
  keyboard: ['press', 'down', 'up', 'type', 'insert_text', 'write', 'hotkey', 'shortcut', 'copy', 'cut', 'paste', 'select_all', 'undo', 'redo', 'escape', 'enter', 'tab', 'shift_tab'],
  touch: ['tap', 'double_tap', 'long_press', 'swipe', 'drag'],
  scroll: ['up', 'down', 'left', 'right', 'to', 'to_top', 'to_bottom', 'to_element', 'by', 'get_position', 'get_dimensions', 'is_at_top', 'is_at_bottom', 'page_down', 'page_up'],
  interaction: ['click', 'double_click', 'right_click', 'type', 'fill', 'clear', 'select', 'check', 'uncheck', 'toggle', 'focus', 'hover', 'press', 'submit', 'reset', 'upload', 'copy', 'paste'],
  forms: ['list', 'get', 'find', 'get_fields', 'get_required_fields', 'get_optional_fields', 'get_values', 'set_values', 'fill', 'autofill', 'clear', 'reset', 'validate', 'get_errors', 'get_validation_state', 'submit'],
  screenshot: ['capture', 'capture_page', 'capture_viewport', 'capture_element', 'capture_region', 'capture_tab', 'capture_window', 'save'],
  downloads: ['list', 'get', 'wait', 'start', 'cancel', 'pause', 'resume', 'open', 'delete', 'get_progress', 'get_filename', 'get_url', 'get_state', 'wait_for_complete', 'clear'],
  uploads: ['set_files', 'select_file', 'select_files', 'clear', 'get_files', 'get_accept_types'],
  clipboard: ['read', 'write', 'get_text', 'set_text', 'clear', 'copy', 'cut', 'paste'],
  storage: ['get_local', 'set_local', 'remove_local', 'clear_local', 'list_local', 'get_session', 'set_session', 'remove_session', 'clear_session', 'list_session'],
  cookies: ['list', 'get', 'set', 'update', 'delete', 'clear', 'clear_domain', 'get_for_domain'],
  credentials: ['list', 'get', 'save', 'update', 'delete', 'fill', 'clear', 'get_autofill_state'],
  javascript: ['evaluate', 'execute'],
  console: ['get_logs', 'get_errors', 'get_warnings', 'get_info', 'clear', 'get_count'],
  performance: ['get_metrics', 'get_navigation_timing', 'get_resource_timing', 'get_paint_timing', 'get_memory', 'get_largest_contentful_paint', 'get_first_contentful_paint', 'get_layout_shifts', 'get_long_tasks'],
  devtools: ['open', 'close', 'inspect'],
  media: ['list', 'get', 'play', 'pause', 'stop', 'seek', 'set_volume', 'mute', 'unmute', 'get_duration', 'get_current_time', 'get_state', 'get_metadata', 'get_transcript', 'get_chapters'],
  security: ['get_state', 'get_origin', 'is_secure', 'get_security_details', 'get_warnings', 'get_mixed_content', 'get_connection'],
  wait: ['for_element', 'for_element_visible', 'for_element_hidden', 'for_text', 'for_url', 'for_navigation', 'for_load', 'for_network_idle', 'for_download', 'for_function', 'for_condition', 'for_timeout'],
  assert: ['element_exists', 'element_visible', 'element_hidden', 'element_enabled', 'element_disabled', 'text_equals', 'text_contains', 'url_equals', 'url_contains', 'title_equals', 'value_equals', 'attribute_equals', 'download_exists', 'page_loaded', 'no_console_errors'],
  task: ['find', 'find_and_click', 'find_and_type', 'fill_form', 'submit_form', 'download', 'upload', 'extract', 'extract_table', 'extract_links', 'extract_text', 'open', 'search', 'wait', 'verify'],
  extract: ['text', 'visible_text', 'links', 'images', 'tables', 'forms', 'metadata', 'structured_data', 'json_ld', 'schema_org', 'article', 'product', 'search_results', 'pdf', 'document'],
  search: ['find', 'get_results', 'get_result', 'next_page', 'previous_page', 'open_result', 'extract_results'],
  webapi: ['get_service_workers', 'get_indexeddb', 'get_cache_storage', 'get_session_storage', 'get_local_storage', 'get_service_worker_state'],
  diagnostics: ['health', 'check_browser', 'check_page', 'check_renderer', 'check_agent_connection', 'get_errors', 'get_warnings'],
  recovery: ['retry', 'refresh_page', 'reacquire_element', 'rebuild_snapshot', 'switch_to_accessibility', 'switch_to_dom', 'restart_tab'],
  context: ['get', 'get_page', 'get_tab', 'get_visible_elements', 'get_recent_actions', 'get_focus', 'get_selection', 'get_navigation', 'get_downloads', 'clear', 'refresh'],
  action: ['trace', 'recent', 'list', 'get', 'get_result', 'get_error', 'get_timing'],
  monitor: ['list', 'get', 'create', 'delete', 'pause', 'resume', 'run'],
  batch: ['execute'],
  parallel: ['execute'],
  snapshot: ['get', 'diff', 'compare', 'get_version'],
  element_memory: ['remember', 'get', 'search', 'invalidate', 'clear'],
  semantic: ['find_action', 'find_content', 'find_form', 'find_navigation', 'find_section'],
  webmcp: ['list_tools', 'call_tool'],
  control: ['get_state', 'pause', 'resume', 'set_site_permission', 'reset_site_permission'],
  agent: ['get_capabilities', 'has_capability', 'observe', 'get_browser_state', 'get_page_state', 'get_context', 'get_snapshot'],
  approval: ['get_pending', 'get'],
  whatsapp: ['get_status', 'open_chat', 'read_chat', 'draft_message', 'send_message'],
});

const ALWAYS_CONFIRM = new Set([
  'browser.restart', 'browser.shutdown', 'browser.clear_cache', 'browser.clear_cookies',
  'browser.clear_storage', 'browser.clear_browsing_data', 'window.close', 'tab.close_all',
  'history.delete', 'history.delete_item', 'history.clear', 'bookmarks.delete',
  'bookmarks.remove', 'forms.submit', 'interaction.submit', 'interaction.upload',
  'uploads.set_files', 'uploads.select_file', 'uploads.select_files', 'downloads.cancel',
  'downloads.open', 'downloads.delete', 'clipboard.write', 'clipboard.set_text',
  'clipboard.clear', 'storage.set_local', 'storage.remove_local', 'storage.clear_local',
  'storage.set_session', 'storage.remove_session', 'storage.clear_session', 'cookies.list',
  'cookies.get', 'cookies.get_for_domain', 'cookies.set', 'cookies.update', 'cookies.delete',
  'cookies.clear', 'cookies.clear_domain', 'javascript.evaluate', 'javascript.execute',
  'credentials.get', 'credentials.save', 'credentials.update', 'credentials.delete',
  'credentials.fill', 'credentials.clear', 'navigation.open_external', 'whatsapp.send_message',
  'whatsapp.read_chat',
  'wait.for_function', 'wait.for_condition', 'screenshot.save', 'downloads.start',
  'task.download', 'task.upload', 'task.submit_form',
  'monitor.create', 'monitor.delete',
  'webmcp.call_tool', 'control.resume', 'control.set_site_permission', 'control.reset_site_permission',
]);

const SEMANTIC_CONFIRM_RE = /\b(buy|purchase|pay|place order|checkout|send|submit|publish|post|delete|remove|confirm|transfer|book|reserve|upload|sign out|log out)\b/i;

const entries = [];
const commandSet = new Set();
for (const [namespace, methods] of Object.entries(COMMANDS)) {
  for (const method of methods) {
    const command = `${namespace}.${method}`;
    if (commandSet.has(command)) continue;
    commandSet.add(command);
    entries.push({ command, namespace, method, risk: ALWAYS_CONFIRM.has(command) ? 'confirm' : 'auto' });
  }
}

function getActionPolicy(command, args = {}) {
  const name = String(command || '').trim();
  if (!commandSet.has(name)) return { supported: false, risk: 'blocked', reason: 'This command is not implemented by Vastra.' };
  let risk = ALWAYS_CONFIRM.has(name) ? 'confirm' : 'auto';
  if (risk === 'auto' && (/^(element|interaction|mouse)\.(click|double_click|right_click|click_element)$/.test(name) || name === 'task.find_and_click')) {
    const semanticTarget = [args.selector, args.text, args.name, args.label, args.description].filter(Boolean).join(' ');
    if (SEMANTIC_CONFIRM_RE.test(semanticTarget)) risk = 'confirm';
  }
  return {
    supported: true,
    risk,
    reason: risk === 'confirm' ? 'This action can change data, send information, expose private data, or affect the browser outside the current page.' : '',
  };
}

function getCapabilityCatalog() {
  const namespaces = {};
  for (const entry of entries) {
    namespaces[entry.namespace] ||= [];
    namespaces[entry.namespace].push({ command: entry.command, risk: entry.risk });
  }
  return {
    version: 1,
    commands: entries,
    namespaces,
    totals: { namespaces: Object.keys(namespaces).length, commands: entries.length },
    safety: { auto: 'Runs automatically', confirm: 'Requires an explicit user approval', blocked: 'Not implemented or prohibited' },
  };
}

module.exports = { COMMANDS, getActionPolicy, getCapabilityCatalog };
