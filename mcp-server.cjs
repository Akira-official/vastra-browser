#!/usr/bin/env node

/**
 * Vastra Model Context Protocol (MCP) Server
 * Allows any local or remote AI agent (like Claude Desktop or Gemini) to interact
 * natively with Vastra Calm Browser over stdio using JSON-RPC 2.0.
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');

// Read config from ~/.vastra-agent.json
const homeDir = os.homedir();
const configPath = path.join(homeDir, '.vastra-agent.json');

let port = 9090;
let token = '';

function loadConfig() {
  try {
    if (fs.existsSync(configPath)) {
      const data = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      port = data.port || 9090;
      token = data.token || '';
    }
  } catch (e) {
    // Fail silently, use defaults
  }
}

// Helper to fetch Vastra REST API
async function callVastraRest(endpoint, body = null) {
  loadConfig();
  const headers = {
    'Content-Type': 'application/json'
  };
  if (token) {
    headers['X-Vastra-Token'] = token;
  }
  const url = `http://127.0.0.1:${port}/api/v1/${endpoint}`;
  const options = {
    method: body ? 'POST' : 'GET',
    headers
  };
  if (body) {
    options.body = JSON.stringify(body);
  }
  const res = await fetch(url, options);
  if (!res.ok) {
    const errText = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(errText); } catch {}
    // Approval-required is a normal tool state, not a transport failure. Return
    // the request ID so the human can approve it in Vastra and the agent can
    // retry the exact same command with approvalId.
    if (parsed?.code === 'APPROVAL_REQUIRED') return parsed;
    throw new Error(`Vastra API error (${res.status}): ${errText}`);
  }
  return res.json();
}

// Read stdin line by line
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false
});

rl.on('line', async (line) => {
  if (!line.trim()) return;
  try {
    const request = JSON.parse(line);
    const response = await handleMcpRequest(request);
    if (response) {
      console.log(JSON.stringify(response));
    }
  } catch (err) {
    console.log(JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error: ' + err.message }
    }));
  }
});

async function handleMcpRequest(req) {
  const { method, params, id } = req;
  if (id === undefined || id === null) return null; // notification

  try {
    switch (method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: {
              name: 'vastra-mcp-server',
              version: '1.0.0'
            }
          }
        };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: [
              {
                name: 'get_capabilities',
                description: 'Discover the truthful Vastra command catalog and which commands require explicit user approval.',
                inputSchema: { type: 'object', properties: {} }
              },
              {
                name: 'get_pending_approvals',
                description: 'List sensitive actions currently waiting for the user in Vastra.',
                inputSchema: { type: 'object', properties: {} }
              },
              {
                name: 'observe',
                description: 'Observe active tab title, URL, screenshot snapshot, and all interactive elements details.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    screenshot: { type: 'boolean', description: 'Whether to include base64 screenshot snapshot image. Set to false for high-speed observe without image.' }
                  }
                }
              },
              {
                name: 'tab_list',
                description: 'List all Vastra tabs with their IDs, titles, URLs, and loading state.',
                inputSchema: { type: 'object', properties: {} }
              },
              {
                name: 'tab_create',
                description: 'Open a URL in a new Vastra tab and wait until the tab view exists.',
                inputSchema: {
                  type: 'object',
                  properties: { url: { type: 'string', description: 'URL or site to open.' } },
                  required: ['url']
                }
              },
              {
                name: 'navigation_go',
                description: 'Navigate the browser to a specific URL.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', description: 'Target tab ID.' },
                    url: { type: 'string', description: 'Destination URL.' }
                  },
                  required: ['id', 'url']
                }
              },
              {
                name: 'locator_find',
                description: 'Search elements in target tab page using CSS, XPath, Text, ARIA role, label, or placeholder.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', description: 'Tab ID.' },
                    selector: { type: 'string', description: 'Selector query (e.g. css=button, role=button, placeholder=Email, text=Submit).' }
                  },
                  required: ['id', 'selector']
                }
              },
              {
                name: 'element_click',
                description: 'Click on a target interactive element.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', description: 'Tab ID.' },
                    elementId: { type: 'string', description: 'Target element ID (e.g. vstr-el-0).' }
                  },
                  required: ['id', 'elementId']
                }
              },
              {
                name: 'element_type',
                description: 'Type text input into a target element.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', description: 'Tab ID.' },
                    elementId: { type: 'string', description: 'Target element ID (e.g. vstr-el-1).' },
                    text: { type: 'string', description: 'Text characters to type.' }
                  },
                  required: ['id', 'elementId', 'text']
                }
              },
              {
                name: 'whatsapp_send_message',
                description: 'Bypass search limits to directly message any phone number on WhatsApp Web.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', description: 'Tab ID loaded on web.whatsapp.com.' },
                    phone: { type: 'string', description: 'International format phone number (e.g. +919876543210).' },
                    text: { type: 'string', description: 'Message body text.' },
                    approvalId: { type: 'string', description: 'Approval ID returned by the first attempt after the user approves it in Vastra.' }
                  },
                  required: ['id', 'phone', 'text']
                }
              },
              {
                name: 'forms_autofill',
                description: 'Fill multiple form input/select/textarea fields in a single step using shadow-piercing semantic match.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', description: 'Tab ID.' },
                    values: { type: 'object', description: 'Key-value map of form field names/labels to text values.' }
                  },
                  required: ['id', 'values']
                }
              },
              {
                name: 'batch_execute',
                description: 'Execute multiple browser commands sequentially on the server in a single request to reduce round-trip latencies.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    actions: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          command: { type: 'string', description: 'Dot-separated command namespace.' },
                          args: { type: 'object', description: 'Command arguments.' }
                        },
                        required: ['command']
                      }
                    }
                  },
                  required: ['actions']
                }
              },
              {
                name: 'page_get_text',
                description: 'Read the visible text from a target tab.',
                inputSchema: {
                  type: 'object',
                  properties: { id: { type: 'string', description: 'Tab ID.' } },
                  required: ['id']
                }
              },
              {
                name: 'custom_action',
                description: 'Execute another implemented Vastra command (for example scroll, windowing, tabs, or clipboard). Unsupported commands fail explicitly.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    command: { type: 'string', description: 'Dot-separated command namespace (e.g. scroll.to_bottom, clipboard.read).' },
                    args: { type: 'object', description: 'Command arguments.' },
                    approvalId: { type: 'string', description: 'Approval ID supplied after the user approves a sensitive action in Vastra.' }
                  },
                  required: ['command']
                }
              }
            ]
          }
        };

      case 'tools/call': {
        const { name, arguments: toolArgs } = params;
        let restRes = null;

        if (name === 'get_capabilities') {
          restRes = await callVastraRest('capabilities');
        } else if (name === 'get_pending_approvals') {
          restRes = await callVastraRest('approvals');
        } else if (name === 'observe') {
          let queryParams = '';
          if (toolArgs && toolArgs.screenshot === false) {
            queryParams = '?screenshot=false';
          }
          restRes = await callVastraRest('observe' + queryParams);
        } else if (name === 'tab_list') {
          restRes = await callVastraRest('action', { command: 'tab.list', args: toolArgs || {} });
        } else if (name === 'tab_create') {
          restRes = await callVastraRest('action', { command: 'tab.create', args: toolArgs });
        } else if (name === 'navigation_go') {
          restRes = await callVastraRest('action', { command: 'navigation.go', args: toolArgs });
        } else if (name === 'locator_find') {
          restRes = await callVastraRest('action', { command: 'locator.find', args: toolArgs });
        } else if (name === 'element_click') {
          restRes = await callVastraRest('action', { command: 'element.click', args: toolArgs });
        } else if (name === 'element_type') {
          restRes = await callVastraRest('action', { command: 'element.type', args: toolArgs });
        } else if (name === 'whatsapp_send_message') {
          const { approvalId, ...args } = toolArgs || {};
          restRes = await callVastraRest('action', { command: 'whatsapp.send_message', args, approvalId });
        } else if (name === 'forms_autofill') {
          restRes = await callVastraRest('action', { command: 'forms.autofill', args: toolArgs });
        } else if (name === 'batch_execute') {
          restRes = await callVastraRest('action', { command: 'batch.execute', args: toolArgs });
        } else if (name === 'page_get_text') {
          restRes = await callVastraRest('action', { command: 'page.get_visible_text', args: toolArgs });
        } else if (name === 'custom_action') {
          restRes = await callVastraRest('action', { command: toolArgs.command, args: toolArgs.args || {}, approvalId: toolArgs.approvalId });
        } else {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: 'Method not found: ' + name }
          };
        }

        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(restRes)
              }
            ]
          }
        };
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: 'Method not found: ' + method }
        };
    }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: 'Internal error: ' + err.message }
    };
  }
}
