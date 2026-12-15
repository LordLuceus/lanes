#!/usr/bin/env node
// Thin stdio wrapper for local MCP clients (SPEC §6.1). Reads a personal
// access token from the environment and proxies each JSON-RPC message to
// the HTTP endpoint. It holds no state: the server is stateless.
//
//   TORALANE_TOKEN=toralane_pat_... TORALANE_URL=https://toralane.example.com node scripts/mcp-stdio.mjs
import { createInterface } from 'node:readline';

const token = process.env.TORALANE_TOKEN;
const endpoint = new URL('/mcp', process.env.TORALANE_URL ?? 'http://localhost:3000').href;
if (!token) {
  console.error('TORALANE_TOKEN is not set. Create a token on the Account page.');
  process.exit(1);
}

const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

async function forward(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(message.params?._meta?.['io.modelcontextprotocol/protocolVersion']
          ? { 'mcp-protocol-version': message.params._meta['io.modelcontextprotocol/protocolVersion'] }
          : {}),
      },
      body: line,
    });
    const text = await res.text();
    if (!text) return; // notifications are acknowledged with an empty 202
    if (res.headers.get('content-type')?.includes('text/event-stream')) {
      for (const event of text.split(/\r?\n\r?\n/)) {
        const data = event
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim())
          .join('');
        if (data) write(JSON.parse(data));
      }
      return;
    }
    const body = JSON.parse(text);
    if (body.jsonrpc) return write(body);
    if (message.id !== undefined) {
      write({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: body.message ?? `HTTP ${res.status}` } });
    }
  } catch (e) {
    if (message.id !== undefined) {
      write({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: `Could not reach ${endpoint}: ${e.message}` } });
    }
  }
}

// Messages are forwarded in order so responses can't overtake each other.
let queue = Promise.resolve();
createInterface({ input: process.stdin }).on('line', (line) => {
  if (line.trim()) queue = queue.then(() => forward(line));
});
