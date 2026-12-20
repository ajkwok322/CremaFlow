import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

let importSeq = 0;
const loadChime = () => import(`../skin/js/chime.js?t=${++importSeq}-${Date.now()}`);

function createMockAudioEnv(options = {}) {
  const created = [];
  const oscillators = [];
  const rafQueue = [];
  const idleQueue = [];

  class MockAudioContext {
    constructor() {
      if (options.throwOnConstruct && options.throwOnConstruct(created.length)) {
        throw new Error('AudioContext construction failed');
      }
      this.state = options.initialState ?? 'suspended';
      this.currentTime = 0;
      this.destination = {};
      this.resumeCalls = 0;
      created.push(this);
    }

    resume() {
      this.resumeCalls += 1;
      if (options.rejectResume && options.rejectResume(this.resumeCalls)) {
        return Promise.reject(new Error('resume blocked'));
      }
      this.state = 'running';
      return Promise.resolve();
    }

    close() {
      this.state = 'closed';
      return Promise.resolve();
    }

    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: {
          value: 440,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
          linearRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
        onended: null,
      };
      oscillators.push(osc);
      return osc;
    }

    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
          linearRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
      };
    }
  }

  globalThis.window = {
    AudioContext: MockAudioContext,
    requestAnimationFrame(cb) {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    requestIdleCallback(cb) {
      idleQueue.push(cb);
      return idleQueue.length;
    },
  };

  return {
    created,
    oscillators,
    flushFrame() {
      while (rafQueue.length) rafQueue.shift()();
    },
    flushIdle() {
      while (idleQueue.length) idleQueue.shift()();
    },
  };
}

describe('chime audio latency and lifecycle', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    delete globalThis.window;
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it('regression: unlockAudio does not synchronously construct AudioContext on cold pointerdown', async () => {
    const env = createMockAudioEnv();
    const { unlockAudio } = await loadChime();

    const unlocked = unlockAudio();
    assert.equal(unlocked, false);
    assert.equal(env.created.length, 0);

    env.flushFrame();
    assert.equal(env.created.length, 0);

    env.flushIdle();
    assert.equal(env.created.length, 1);
    assert.equal(env.created[0].resumeCalls, 0);
    assert.equal(env.oscillators.length, 0);
  });

  it('prepareAudio warms silently without resuming or creating duplicates', async () => {
    const env = createMockAudioEnv({ initialState: 'suspended' });
    const { prepareAudio } = await loadChime();

    assert.equal(prepareAudio(), true);
    assert.equal(prepareAudio(), true);
    assert.equal(env.created.length, 1);
    assert.equal(env.created[0].resumeCalls, 0);
    assert.equal(env.oscillators.length, 0);
  });

  it('unlockAudio resumes suspended context and avoids repeated gesture work', async () => {
    const env = createMockAudioEnv({ initialState: 'suspended' });
    const { prepareAudio, unlockAudio } = await loadChime();

    prepareAudio();
    unlockAudio();
    unlockAudio();
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(env.created[0].resumeCalls, 1);
    assert.equal(env.created[0].state, 'running');
    assert.equal(unlockAudio(), true);
    assert.equal(env.created[0].resumeCalls, 1);
  });

  it('retries after construction and resume failures without unhandled rejections', async () => {
    let constructAttempts = 0;
    let resumeAttempts = 0;
    const env = createMockAudioEnv({
      throwOnConstruct: () => ++constructAttempts === 1,
      rejectResume: () => ++resumeAttempts === 1,
    });
    const { prepareAudio, unlockAudio } = await loadChime();

    assert.equal(prepareAudio(), false);
    assert.equal(env.created.length, 0);

    assert.equal(prepareAudio(), true);
    assert.equal(env.created.length, 1);

    unlockAudio();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(env.created[0].state, 'suspended');
    assert.equal(env.created[0].resumeCalls, 1);

    unlockAudio();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(env.created[0].state, 'running');
    assert.equal(env.created[0].resumeCalls, 2);
  });

  it('restores a closed context on next prepareAudio', async () => {
    const env = createMockAudioEnv({ initialState: 'running' });
    const { prepareAudio } = await loadChime();

    assert.equal(prepareAudio(), true);
    assert.equal(env.created.length, 1);

    await env.created[0].close();
    assert.equal(prepareAudio(), true);
    assert.equal(env.created.length, 2);
  });

  it('lazy-creates audio context on cold explicit playback', async () => {
    const env = createMockAudioEnv({ initialState: 'running' });
    const { playChime, playFirstDropTone } = await loadChime();
    assert.equal(env.created.length, 0);
    assert.equal(playChime('bell'), true);
    assert.equal(env.created.length, 1);
    const afterChime = env.oscillators.length;
    assert.ok(afterChime > 0);
    assert.equal(playFirstDropTone(), true);
    assert.ok(env.oscillators.length > afterChime);
    assert.equal(env.created.length, 1);
  });
});
