import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleBroadcast } from '../../src/broadcast/handler';
import type { BroadcastResponse } from '../../src/broadcast/lines';
import { parseBroadcastRequest, type BroadcastRequest } from '../../src/broadcast/request';
import { createUndertow, milestone, pace, START_PACING, UNDERTOW_PACING, type UndertowOptions } from '../../src/broadcast/undertow';
import type { HeatView, Incident } from '../../src/sim';

const at = { x: 0, y: 0, z: 0 };
const completed: Incident = { kind: 'job-completed', tick: 100, district: 'marina', position: at, outfit: 'pink-jacket', witnessCount: 0, jobId: 1, jobKind: 'snatch', vehicleType: 'van', colour: 'white', payout: 500, bonus: 100, witnesses: 0, peakHeat: 20, seconds: 90 };
const failedAtDawn: Incident = { kind: 'job-failed', tick: 100, district: 'marina', position: at, outfit: 'pink-jacket', witnessCount: 0, jobId: 2, jobKind: 'tail', vehicleType: null, colour: null, reason: 'dawn' };
const arrest: Incident = { kind: 'arrest', tick: 100, district: 'causeway', position: at, outfit: 'pink-jacket', witnessCount: 0, fine: 250, vehicleType: 'muscle', colour: 'red' };
const cold: HeatView = { value: 0, level: 0, status: 'cold' };
const pursued: HeatView = { value: 70, level: 4, status: 'pursued' };
const TPS = 60;

describe('Undertow milestones', () => {
  it('marks a Job done or failed, an arrest, and the end of a chase without one', () => {
    expect(milestone([completed], cold, false).trigger).toBe('job-completed');
    expect(milestone([{ ...failedAtDawn, reason: 'spotted' } as Incident], cold, false).trigger).toBe('job-failed');
    expect(milestone([arrest, completed], cold, true)).toEqual({ trigger: 'arrest', chasing: false });
    expect(milestone([], pursued, false)).toEqual({ trigger: null, chasing: true });
    expect(milestone([], { value: 30, level: 2, status: 'searching' }, true)).toEqual({ trigger: null, chasing: true });
    expect(milestone([], cold, true)).toEqual({ trigger: 'chase-escaped', chasing: false });
  });

  it('leaves a Job abandoned at dawn to the Dawn News', () => {
    expect(milestone([failedAtDawn], cold, false).trigger).toBeNull();
  });
});

describe('Undertow pacing', () => {
  it('airs at most a few segments a Night, never too close together', () => {
    const gap = UNDERTOW_PACING.minGapSeconds * TPS;
    let state = START_PACING;
    const aired: number[] = [];
    // A milestone every 10 s for a whole Night.
    for (let tick = 0; tick < 25 * 60 * TPS; tick += 10 * TPS) {
      const result = pace(state, tick, 'job-completed', UNDERTOW_PACING, TPS);
      state = result.state;
      if (result.air) aired.push(tick);
    }
    expect(aired).toHaveLength(UNDERTOW_PACING.maxPerNight);
    aired.slice(1).forEach((tick, i) => expect(tick - aired[i]!).toBeGreaterThanOrEqual(gap));
  });

  it('does nothing without a milestone', () => {
    expect(pace(START_PACING, 500, null, UNDERTOW_PACING, TPS)).toEqual({ state: START_PACING, air: false });
  });
});

function harness(overrides: Partial<UndertowOptions> = {}) {
  const requests: BroadcastRequest[] = [];
  const aired: BroadcastResponse[] = [];
  const answer: BroadcastResponse = { lines: [{ speaker: 'dex', text: 'Live from The Undertow.' }], live: true };
  const undertow = createUndertow({
    enabled: true,
    night: 2,
    ticksPerSecond: TPS,
    context: () => ({ debt: 5000, moneyEarned: 600 }),
    request: async (request) => {
      requests.push(request);
      return answer;
    },
    air: (segment) => aired.push(segment),
    ...overrides,
  });
  return { undertow, requests, aired };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the Undertow during a Night', () => {
  afterEach(() => vi.useRealTimers());

  it('asks the endpoint for a segment at a milestone, with the Night so far, and airs it', async () => {
    const { undertow, requests, aired } = harness();
    undertow.observe(100, cold, [completed]);
    await flush();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ kind: 'undertow', trigger: 'job-completed', night: 2, debt: 5000, moneyEarned: 600 });
    expect(parseBroadcastRequest(requests[0]).ok).toBe(true);
    expect(aired).toEqual([{ lines: [{ speaker: 'dex', text: 'Live from The Undertow.' }], live: true }]);
  });

  it('respects the rate limit across a Night', async () => {
    const { undertow, requests } = harness();
    undertow.observe(100, cold, [completed]);
    await flush();
    undertow.observe(100 + 30 * TPS, cold, [arrest]); // too soon
    await flush();
    undertow.observe(100 + 91 * TPS, cold, [arrest]);
    await flush();
    expect(requests.map((r) => r.trigger)).toEqual(['job-completed', 'arrest']);
  });

  it('with Broadcasts off, sends no requests and airs nothing, but still keeps the Night’s log', async () => {
    const { undertow, requests, aired } = harness({ enabled: false });
    undertow.observe(100, cold, [completed]);
    undertow.observe(10_000, cold, [arrest]);
    await flush();
    expect(requests).toEqual([]);
    expect(aired).toEqual([]);
    expect(undertow.log).toEqual([completed, arrest]);
  });

  it('airs the pre-written segment when the endpoint is too slow, and drops the late answer', async () => {
    vi.useFakeTimers();
    const aired: BroadcastResponse[] = [];
    let answer: (response: BroadcastResponse) => void = () => undefined;
    const { undertow } = harness({ request: () => new Promise((resolve) => (answer = resolve)), air: (segment) => aired.push(segment), deadlineMs: 50 });
    undertow.observe(100, cold, [completed]);
    await vi.advanceTimersByTimeAsync(60);
    expect(aired).toHaveLength(1);
    expect(aired[0]).toMatchObject({ live: false });
    expect(aired[0]!.lines.every((l) => l.speaker === 'dex')).toBe(true);
    answer({ lines: [{ speaker: 'dex', text: 'Too late.' }], live: true });
    await vi.advanceTimersByTimeAsync(10);
    expect(aired).toHaveLength(1);
  });

  it('lets a milestone pass while Dex is still on air', async () => {
    let answer: (response: BroadcastResponse) => void = () => undefined;
    const { undertow, requests } = harness({
      request: (request) => {
        requests.push(request);
        return new Promise((resolve) => (answer = resolve));
      },
    });
    undertow.observe(100, cold, [completed]);
    undertow.observe(100 + 200 * TPS, cold, [arrest]);
    expect(requests).toHaveLength(1);
    answer({ lines: [{ speaker: 'dex', text: 'Done.' }], live: true });
  });
});

describe('the Broadcast endpoint for Undertow segments', () => {
  const segment: BroadcastRequest = {
    kind: 'undertow',
    trigger: 'arrest',
    night: 3,
    ending: null,
    debt: 4000,
    moneyEarned: 300,
    incidents: [{ kind: 'arrest', district: 'causeway', vehicleType: 'muscle', colour: 'red', outfit: 'pink-jacket', witnesses: 0, jobKind: null, reason: null, amount: 250 }],
  };

  it('needs a trigger for an Undertow segment, and refuses one on the Dawn News', async () => {
    expect((await handleBroadcast({ ...segment, trigger: null }, { generate: null, timeoutMs: 0 })).status).toBe(400);
    expect((await handleBroadcast({ ...segment, trigger: 'heist' }, { generate: null, timeoutMs: 0 })).status).toBe(400);
    expect((await handleBroadcast({ ...segment, kind: 'dawn-news' }, { generate: null, timeoutMs: 0 })).status).toBe(400);
  });

  it('gives Dex his own prompt and takes only his lines', async () => {
    let system = '';
    const dex = { speaker: 'dex', text: 'Blue lights on the Causeway tonight. Somebody paid 250 for that. Back to the music.' };
    const result = await handleBroadcast(segment, {
      generate: async (input) => {
        system = input.system;
        return JSON.stringify({ lines: [dex] });
      },
      timeoutMs: 2000,
    });
    expect(system).toMatch(/Dex Marlow/);
    expect(result.body).toEqual({ lines: [dex], live: true });
    const anchor = await handleBroadcast(segment, { generate: async () => JSON.stringify({ lines: [{ ...dex, speaker: 'anchor' }] }), timeoutMs: 2000 });
    expect(anchor.body).toMatchObject({ live: false, reason: 'invalid' });
  });

  it('falls back to a pre-written segment about the trigger, in Dex’s voice', async () => {
    const result = await handleBroadcast(segment, { generate: null, timeoutMs: 0 });
    const body = result.body as BroadcastResponse;
    expect(body.live).toBe(false);
    expect(body.lines.every((l) => l.speaker === 'dex')).toBe(true);
    expect(body.lines.map((l) => l.text).join(' ')).toMatch(/Causeway/);
    for (const trigger of ['job-completed', 'job-failed', 'chase-escaped'] as const) {
      const other = (await handleBroadcast({ ...segment, trigger }, { generate: null, timeoutMs: 0 })).body as BroadcastResponse;
      expect(other.lines.length).toBeGreaterThan(0);
    }
  });
});

describe('cueing a segment', () => {
  it('is paced and silenced like a real milestone, and adds nothing to the log', async () => {
    const { undertow, requests } = harness();
    undertow.cue(100, 'chase-escaped');
    await flush();
    undertow.cue(200, 'arrest'); // inside the gap
    await flush();
    expect(requests.map((r) => r.trigger)).toEqual(['chase-escaped']);
    expect(undertow.log).toEqual([]);
    const off = harness({ enabled: false });
    off.undertow.cue(100, 'arrest');
    await flush();
    expect(off.requests).toEqual([]);
  });
});

describe('pre-written segments without an Incident behind them', () => {
  it('still read naturally', async () => {
    for (const trigger of ['job-completed', 'job-failed', 'arrest', 'chase-escaped'] as const) {
      const request: BroadcastRequest = { kind: 'undertow', trigger, night: 1, ending: null, debt: 6000, moneyEarned: 0, incidents: [] };
      const body = (await handleBroadcast(request, { generate: null, timeoutMs: 0 })).body as BroadcastResponse;
      const text = body.lines.map((l) => l.text).join(' ');
      expect(text).not.toMatch(/in the island|from null|undefined/);
    }
  });
});

describe('pre-written segments about her on foot', () => {
  it('do not describe a car', async () => {
    const onFoot = { kind: 'arrest' as const, district: 'marina' as const, vehicleType: null, colour: null, outfit: 'black-hoodie' as const, witnesses: 0, jobKind: null, reason: null, amount: 250 };
    for (const night of [1, 2, 3, 4]) {
      const request: BroadcastRequest = { kind: 'undertow', trigger: 'arrest', night, ending: null, debt: 6000, moneyEarned: 0, incidents: [onFoot] };
      const body = (await handleBroadcast(request, { generate: null, timeoutMs: 0 })).body as BroadcastResponse;
      expect(body.lines.map((l) => l.text).join(' ')).not.toMatch(/car I could not/);
    }
  });
});
