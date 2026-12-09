import assert from 'node:assert/strict';

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NormalizedMessage, Project, ProjectSession } from '@/shared/types';

/**
 * The transcript's viewport follows the newest message. It used to be driven
 * by the identity of the last visible message, which only changes when a row
 * is added or replaced — not when the row grows. A reply that streamed in, a
 * compaction that replaced the row it interrupted, a lazy row that mounted:
 * each left the viewport where it was, so the view stopped showing the newest
 * message (2026-12-09).
 *
 * The follow is now driven by the transcript's size instead, and the size
 * change is also what tells a scroll the user made apart from the scroll the
 * browser makes on its own to keep the visible content put.
 */

vi.mock('@/shared/api', () => ({
  api: {
    providers: {
      sessionTokenUsage: () => Promise.resolve({ ok: false, json: async () => ({}) }),
    },
  },
}));

const SESSION_A = 'session-a';

const project: Project = {
  projectId: 'project-1',
  path: '/repo',
  fullPath: '/repo',
  displayName: 'Repo',
  isStarred: false,
};

/**
 * jsdom has no layout, so scrollHeight/clientHeight are stubbed and assigning
 * scrollTop is recorded instead of moving anything.
 */
function createContainer(scrollHeight: number, clientHeight: number) {
  const element = document.createElement('div');
  const writes: number[] = [];
  let height = scrollHeight;
  let scrollTop = scrollHeight - clientHeight;

  Object.defineProperty(element, 'scrollHeight', { get: () => height });
  Object.defineProperty(element, 'clientHeight', { get: () => clientHeight });
  Object.defineProperty(element, 'scrollTop', {
    get: () => scrollTop,
    set: (next: number) => {
      scrollTop = next;
      writes.push(next);
    },
  });

  // The transcript pane renders the content the observer watches.
  const content = document.createElement('div');
  content.setAttribute('data-chat-scroll-content', '');
  element.appendChild(content);

  return {
    element: element as HTMLDivElement,
    writes,
    get scrollHeight() {
      return height;
    },
    set scrollHeight(next: number) {
      height = next;
    },
    set scrollTop(next: number) {
      scrollTop = next;
    },
  };
}

/** The observer the hook installs, with a hand-driven trigger. */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];

  callback: ResizeObserverCallback;
  targets = new Set<Element>();

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element) {
    this.targets.add(target);
  }

  unobserve(target: Element) {
    this.targets.delete(target);
  }

  disconnect() {
    this.targets.clear();
  }

  trigger() {
    this.callback(
      [...this.targets].map((target) => ({ target } as ResizeObserverEntry)),
      this as unknown as ResizeObserver,
    );
  }
}

function buildMessage(index: number, timestamp: string): NormalizedMessage {
  return {
    id: `m-${index}`,
    kind: 'text',
    role: index % 2 === 0 ? 'user' : 'assistant',
    provider: 'claude',
    sessionId: SESSION_A,
    content: `message ${index}`,
    timestamp,
  } as NormalizedMessage;
}

function createStore(messagesBySession: Map<string, NormalizedMessage[]>) {
  const slotFor = (sessionId: string) => ({
    fetchedAt: 1,
    status: 'idle' as const,
    total: messagesBySession.get(sessionId)?.length ?? 0,
    hasMore: false,
    offset: messagesBySession.get(sessionId)?.length ?? 0,
  });

  return {
    fetchFromServer: vi.fn(async (sessionId: string) => slotFor(sessionId)),
    fetchMore: vi.fn(async (sessionId: string) => ({ slot: slotFor(sessionId), prependedCount: 0 })),
    appendRealtime: vi.fn(),
    refreshLatestFromServer: vi.fn(async (sessionId: string) => ({
      slot: slotFor(sessionId),
      applied: true,
      changed: false,
      deferred: false,
    })),
    setActiveSession: vi.fn(),
    isStale: vi.fn(() => false),
    updateStreaming: vi.fn(),
    finalizeStreaming: vi.fn(),
    getMessages: vi.fn((sessionId: string) => messagesBySession.get(sessionId) ?? []),
    getSessionSlot: vi.fn((sessionId: string) => slotFor(sessionId)),
  };
}

async function renderChatSessionState(options: {
  store: ReturnType<typeof createStore>;
  messages: Map<string, NormalizedMessage[]>;
}) {
  const { useChatSessionState } = await import('@/modules/chat/hooks/useChatSessionState');

  return renderHook(
    ({ session }: { session: ProjectSession }) =>
      useChatSessionState({
        isActive: true,
        selectedProject: project,
        selectedSession: session,
        ws: null,
        sendMessage: vi.fn(),
        resetStreamingState: vi.fn(),
        statusCheckSentAtRef: { current: new Map() },
        lastSeqRef: { current: new Map() },
        sessionStore: options.store as never,
      }),
    { initialProps: { session: { id: SESSION_A } as ProjectSession } },
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  FakeResizeObserver.instances = [];
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

/**
 * Mounts the hook with a container attached, then lets one more message
 * through so the observer's effect runs with the container in place.
 */
async function mountWithContainer(container: ReturnType<typeof createContainer>) {
  const messages = new Map<string, NormalizedMessage[]>([
    [SESSION_A, [buildMessage(0, '2026-01-01T00:00:00.000Z')]],
  ]);
  const store = createStore(messages);
  const rendered = await renderChatSessionState({ store, messages });

  (rendered.result.current.scrollContainerRef as { current: HTMLDivElement | null }).current = container.element;

  messages.set(SESSION_A, [
    ...messages.get(SESSION_A)!,
    buildMessage(1, '2026-01-01T00:00:01.000Z'),
  ]);
  act(() => {
    rendered.rerender({ session: { id: SESSION_A } as ProjectSession });
  });

  return rendered;
}

describe('following the tail', () => {
  it('re-pins the view when the transcript changes size', async () => {
    const container = createContainer(5000, 500);
    await mountWithContainer(container);

    expect(FakeResizeObserver.instances.length).toBeGreaterThan(0);
    container.writes.length = 0;

    // The reply streamed in and the transcript grew.
    container.scrollHeight = 6000;
    act(() => {
      FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1].trigger();
    });

    expect(container.writes).toContain(container.scrollHeight);
  });

  it('does not read the browser\'s own scroll as the user scrolling up', async () => {
    const container = createContainer(5000, 500);
    const { result } = await mountWithContainer(container);

    // The observation lands first, so the next height change is a real one.
    act(() => {
      FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1].trigger();
    });

    // The transcript grew and the browser anchored the viewport to keep the
    // visible content put: the height changed and the scroll position moved.
    container.scrollHeight = 6000;
    container.scrollTop = 100;
    act(() => {
      void result.current.handleScroll();
    });

    assert.equal(
      result.current.isUserScrolledUp,
      false,
      'a scroll the browser made must not latch "scrolled up" — the view would stop following the newest message',
    );
  });

  it('still lifts the view off the tail when the user scrolls up', async () => {
    const container = createContainer(5000, 500);
    const { result } = await mountWithContainer(container);

    act(() => {
      FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1].trigger();
    });

    container.scrollTop = 100;
    act(() => {
      result.current.handleUserScroll();
    });

    assert.equal(result.current.isUserScrolledUp, true);
  });

  it('does not pull the view back down while the user reads further up', async () => {
    const container = createContainer(5000, 500);
    const { result } = await mountWithContainer(container);

    act(() => {
      FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1].trigger();
    });

    container.scrollTop = 100;
    act(() => {
      result.current.handleUserScroll();
    });
    container.writes.length = 0;

    // The transcript keeps growing while the user reads.
    container.scrollHeight = 6000;
    act(() => {
      FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1].trigger();
    });

    assert.deepEqual(container.writes, []);
  });
});
