import { describe, expect, it } from 'vitest';
import { requestBroadcast, sanitise, toWire } from '../../src/broadcast/client';
import { parseBroadcastRequest, type BroadcastRequest } from '../../src/broadcast/request';
import type { Incident } from '../../src/sim';

const incidents: Incident[] = [
  { kind: 'vehicle-taken', tick: 10, district: 'marina', position: { x: 0, y: 0, z: 0 }, outfit: 'pink-jacket', witnessCount: 2, vehicleId: 4, vehicleType: 'van', colour: 'white' },
  { kind: 'arrest', tick: 99, district: 'motel-strip', position: { x: 0, y: 0, z: 0 }, outfit: 'pink-jacket', witnessCount: 0, fine: 250, vehicleType: null, colour: null },
  { kind: 'job-completed', tick: 120, district: 'marina', position: { x: 0, y: 0, z: 0 }, outfit: 'pink-jacket', witnessCount: 0, jobId: 1, jobKind: 'snatch', vehicleType: 'van', colour: 'white', payout: 500, bonus: 200, witnesses: 0, peakHeat: 20, seconds: 90 },
];
const request: BroadcastRequest = { kind: 'dawn-news', night: 1, ending: null, debt: 6000, moneyEarned: 450, incidents: toWire(incidents) };

describe('the Broadcast client', () => {
  it('sends only what the endpoint accepts', () => {
    const parsed = parseBroadcastRequest(JSON.parse(JSON.stringify(request)));
    expect(parsed.ok).toBe(true);
    expect(request.incidents[2]).toMatchObject({ kind: 'job-completed', jobKind: 'snatch', amount: 700 });
    expect(request.incidents[1]).toMatchObject({ kind: 'arrest', amount: 250 });
  });

  it('airs live lines when the endpoint answers', async () => {
    const lines = [
      { speaker: 'anchor', text: 'Good morning, Brine Key.' },
      { speaker: 'reporter', text: 'A white van left the Marina in a hurry.' },
      { speaker: 'anchor', text: 'That is the Dawn News.' },
    ];
    const fake = (async () => new Response(JSON.stringify({ lines, live: true }))) as typeof fetch;
    expect(await requestBroadcast(request, { fetch: fake })).toEqual({ lines, live: true });
  });

  it('falls back in the browser when the endpoint is missing, broken or slow, and when AI is off', async () => {
    const missing = (async () => new Response('nope', { status: 404 })) as typeof fetch;
    const broken = (async () => new Response(JSON.stringify({ lines: 'x' }))) as typeof fetch;
    const failing = (async () => Promise.reject(new Error('offline'))) as typeof fetch;
    const slow = ((_: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as typeof fetch;
    for (const fake of [missing, broken, failing]) {
      expect(await requestBroadcast(request, { fetch: fake })).toMatchObject({ live: false, reason: 'offline' });
    }
    expect(await requestBroadcast(request, { fetch: slow, timeoutMs: 20 })).toMatchObject({ live: false, reason: 'offline' });
    const off = await requestBroadcast(request, { disabled: true });
    expect(off).toMatchObject({ live: false, reason: 'disabled' });
    expect(off.lines.map((l) => l.text).join(' ')).toMatch(/Marina/);
  });

  it('brings out-of-range values into range, so the Dawn News always airs', async () => {
    // A Free Night past 999 and a fractional fine would otherwise be refused by the endpoint.
    const odd: BroadcastRequest = { ...request, night: 1200, moneyEarned: 12.6, incidents: [{ ...request.incidents[1]!, amount: 250.5 }] };
    const clean = sanitise(odd);
    expect(parseBroadcastRequest(clean).ok).toBe(true);
    expect(clean).toMatchObject({ night: 999, moneyEarned: 13 });
    const sent: unknown[] = [];
    const recording = (async (_: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response('nope', { status: 400 });
    }) as typeof fetch;
    const news = await requestBroadcast(odd, { fetch: recording });
    expect(parseBroadcastRequest(sent[0]).ok).toBe(true);
    expect(news.lines.length).toBeGreaterThan(0);
  });

  it('airs the quiet-Night lines rather than nothing if a request is still refused', async () => {
    const unknown = { ...request, incidents: [{ ...request.incidents[0]!, kind: 'alien-landing' }] } as unknown as BroadcastRequest;
    const news = await requestBroadcast(unknown, { disabled: true });
    expect(news.lines.length).toBeGreaterThan(0);
    expect(news).toMatchObject({ live: false, reason: 'disabled' });
  });

  it('takes a live Undertow segment in Dex’s voice, and rejects one in the wrong shape', async () => {
    const segment: BroadcastRequest = { ...request, kind: 'undertow', trigger: 'job-completed' };
    const dex = [{ speaker: 'dex', text: 'A clean one in the Marina tonight. Back to the music.' }];
    const answering = (lines: unknown) => (async () => new Response(JSON.stringify({ lines, live: true }))) as typeof fetch;
    expect(await requestBroadcast(segment, { fetch: answering(dex) })).toEqual({ lines: dex, live: true });
    // An anchor on The Undertow, or Dex on the Dawn News, is not what was asked for.
    expect(await requestBroadcast(segment, { fetch: answering([{ speaker: 'anchor', text: 'Good morning.' }]) })).toMatchObject({ live: false });
    expect(await requestBroadcast(request, { fetch: answering([...dex, ...dex, ...dex]) })).toMatchObject({ live: false });
  });
});

