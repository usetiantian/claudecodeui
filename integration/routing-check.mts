/**
 * HOW TO RUN
 *   npx tsx integration/routing-check.mts
 *
 * It stands up a fake Anthropic endpoint on 127.0.0.1 and starts the real
 * Agent SDK the way the Claude provider does (endpoint in the process env AND
 * in the CLI-level settings, user-level settings excluded). The fake endpoint
 * records what actually arrived, so the printout proves where the request went
 * and which key was used - the check that the global settings.json can no
 * longer hijack the model routing.
 */
import http from 'node:http';

import { query } from '@anthropic-ai/claude-agent-sdk';

import { buildRoutedSettings } from '../server/modules/providers/list/claude/userSettings.js';
import { resolveClaudeCodeExecutablePath } from '../server/shared/claude-cli-path.js';

const PORT = 9912;
const hits: Array<{ model: string; auth: string | undefined }> = [];

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    hits.push({
      model: (body.match(/"model"\s*:\s*"([^"]+)"/) || [])[1] || '',
      auth: req.headers.authorization || (req.headers['x-api-key'] as string | undefined),
    });
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { type: 'test_stop' } }));
  });
});

await new Promise<void>((resolve) => server.listen(PORT, '127.0.0.1', () => resolve()));

const routeEnv = {
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${PORT}`,
  ANTHROPIC_AUTH_TOKEN: 'sk-routing-test',
};

// The same shape the provider builds: the endpoint in the process env AND in
// the CLI-level settings, with the user-level settings excluded.
const sdkOptions: Record<string, unknown> = {
  model: 'MiniMax-M4',
  env: { ...process.env, ...routeEnv },
  extraArgs: { settings: buildRoutedSettings(routeEnv) },
  settingSources: ['project', 'local'],
};

const executable = resolveClaudeCodeExecutablePath(process.env.CLAUDE_CLI_PATH);
if (executable) sdkOptions.pathToClaudeCodeExecutable = executable;

async function* promptStream() {
  yield {
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text: 'ping' }] },
    session_id: 'routing-check',
    parent_tool_use_id: null,
    uuid: 'routing-check',
  };
}

try {
  const q = query({ prompt: promptStream() as never, options: sdkOptions as never });
  for await (const _message of q) {
    // The fake endpoint answers with an error, so the stream ends quickly.
    void _message;
  }
} catch {
  // Expected: the fake endpoint returns an error envelope.
}

server.close();
console.log('hits:', JSON.stringify(hits));
console.log(hits.length > 0 && hits[0].model === 'MiniMax-M4' ? 'ROUTING_OK' : 'ROUTING_MISSED');
process.exit(0);
