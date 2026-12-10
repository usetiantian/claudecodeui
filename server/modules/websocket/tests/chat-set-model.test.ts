import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { closeConnection, initializeDatabase, sessionsDb } from '@/modules/database/index.js';
import { handleChatConnection } from '@/modules/websocket/services/chat-websocket.service.js';
import { connectedClients } from '@/modules/websocket/services/websocket-state.service.js';

const SESSION_ID = 'set-model-session';

function createFakeSocket() {
  const socket = new EventEmitter() as EventEmitter & {
    readyState: number;
    frames: Array<Record<string, unknown>>;
    send: (data: string) => void;
  };
  socket.readyState = 1;
  socket.frames = [];
  socket.send = (data: string) => socket.frames.push(JSON.parse(data) as Record<string, unknown>);
  return socket;
}

type ModelCall = { provider: string; sessionId: string; model: string };

/**
 * A gateway whose runtime switches the model of a live session as `switches`
 * says. `throws` makes the runtime fail the way a dead CLI would.
 */
async function withGateway(
  { switches, throws = false }: { switches: boolean; throws?: boolean },
  runTest: (context: { socket: ReturnType<typeof createFakeSocket>; calls: ModelCall[] }) => Promise<void>,
): Promise<void> {
  const previousDatabasePath = process.env.DATABASE_PATH;
  const tempDirectory = await mkdtemp(path.join(os.tmpdir(), 'chat-set-model-'));

  closeConnection();
  process.env.DATABASE_PATH = path.join(tempDirectory, 'auth.db');
  await initializeDatabase();

  const calls: ModelCall[] = [];
  const socket = createFakeSocket();

  try {
    sessionsDb.createAppSession(SESSION_ID, 'claude', tempDirectory);

    handleChatConnection(
      socket as never,
      { user: { id: 1 } } as never,
      {
        runtime: {
          hasRuntime: () => true,
          setModel: async (provider: string, sessionId: string, model: string) => {
            calls.push({ provider, sessionId, model });
            if (throws) throw new Error('the CLI is gone');
            return switches;
          },
        } as never,
      },
    );

    await runTest({ socket, calls });
  } finally {
    connectedClients.clear();
    closeConnection();
    if (previousDatabasePath === undefined) {
      delete process.env.DATABASE_PATH;
    } else {
      process.env.DATABASE_PATH = previousDatabasePath;
    }
    await rm(tempDirectory, { recursive: true, force: true });
  }
}

/** The handler is async and the socket listener does not await it. */
const settle = () => new Promise((resolve) => { setTimeout(resolve, 30); });

test('chat.set-model hands the model to the session\'s provider runtime', async () => {
  await withGateway({ switches: true }, async ({ socket, calls }) => {
    socket.emit('message', JSON.stringify({
      type: 'chat.set-model',
      sessionId: SESSION_ID,
      model: 'MiniMax-M3.1-Flash[1m]',
    }));
    await settle();

    assert.equal(calls.length, 1);
    // The provider comes from the session row, never from the frame.
    assert.equal(calls[0].provider, 'claude');
    assert.equal(calls[0].sessionId, SESSION_ID);
    assert.equal(calls[0].model, 'MiniMax-M3.1-Flash[1m]');
    // The sender learns the switch took effect inside the running process.
    assert.equal(socket.frames.length, 1);
    assert.equal(socket.frames[0].kind, 'chat_model_set');
    assert.equal(socket.frames[0].sessionId, SESSION_ID);
    assert.equal(socket.frames[0].model, 'MiniMax-M3.1-Flash[1m]');
  });
});

test('a session with no live process is reported, and the stored choice still applies', async () => {
  await withGateway({ switches: false }, async ({ socket, calls }) => {
    socket.emit('message', JSON.stringify({ type: 'chat.set-model', sessionId: SESSION_ID, model: 'MiniMax-M4' }));
    await settle();

    assert.equal(calls.length, 1);
    assert.equal(socket.frames.at(-1)?.code, 'SET_MODEL_UNAVAILABLE');
    assert.equal(socket.frames.at(-1)?.model, 'MiniMax-M4');
  });
});

test('a switch the runtime cannot perform is reported as a failure', async () => {
  await withGateway({ switches: true, throws: true }, async ({ socket }) => {
    socket.emit('message', JSON.stringify({ type: 'chat.set-model', sessionId: SESSION_ID, model: 'MiniMax-M4' }));
    await settle();

    assert.equal(socket.frames.at(-1)?.code, 'SET_MODEL_FAILED');
  });
});

test('a switch without a model is refused before it reaches the runtime', async () => {
  await withGateway({ switches: true }, async ({ socket, calls }) => {
    socket.emit('message', JSON.stringify({ type: 'chat.set-model', sessionId: SESSION_ID, model: '  ' }));
    await settle();

    assert.equal(calls.length, 0);
    assert.equal(socket.frames.at(-1)?.code, 'MODEL_REQUIRED');
  });
});

test('a switch without a session is refused before it reaches the runtime', async () => {
  await withGateway({ switches: true }, async ({ socket, calls }) => {
    socket.emit('message', JSON.stringify({ type: 'chat.set-model', model: 'MiniMax-M4' }));
    await settle();

    assert.equal(calls.length, 0);
    assert.equal(socket.frames.at(-1)?.code, 'SESSION_ID_REQUIRED');
  });
});
