# 16: Voices

**What to build:** Broadcast lines are spoken: Dex Marlow and the Dawn News anchor through hosted text-to-speech via the same capped server, cached per line, with pre-recorded fallback clips. Rosa reacts briefly to big moments in her own voice, and the story intro is voiced.

**Blocked by:** 15 The Undertow live

**Status:** done (live speech needs `BROADCAST_SIGNING_KEY` in Vercel; see Comments)

- [x] Text-to-speech requests go through the capped server and identical lines are served from cache
- [x] Fallback lines have pre-recorded clips so the game is fully voiced without live AI
- [x] Dex, the anchor and Rosa each have a distinct voice
- [x] The story intro introduces Rosa, The Debt and The Undertow, and can be skipped
- [x] The control primer plays on the first Night
- [x] Tests: a cache hit makes no provider call; a cap hit falls back to clips

## Comments

- 2026-12-06: Built.
  - **The speech endpoint** (`src/broadcast/speech.ts`, `api/speech.ts`).
    - Voices only lines the Broadcast endpoint signed: HMAC-SHA256 with `BROADCAST_SIGNING_KEY`, via Web Crypto. Lines are signed for every reply, live or pre-written.
    - Calls ElevenLabs Flash v2.5 through the AI Gateway, so the Gateway's credit stays the cap.
    - Caching: an in-memory LRU per instance keyed by speaker and text. A cache hit makes no provider call. Responses are immutable for the CDN.
    - Limits: 30 a minute per IP and a 6 s timeout.
    - Refusals: the cap, a 429 (the Gateway's free tier allows 5 speech requests a minute) or no key → 503, and the client falls back.
  - **Clips.** All 32 fixed lines are recorded in `public/voice/` with a manifest (`pnpm voice:record`, spaced for the rate limit) and logged in ASSETS.md. Two were transcribed back to check them.
  - **Voice player** (`src/audio/voice.ts`): clip → live (signed lines only) → browser speech synthesis → silent with subtitles. Fetches and browser speech are time-bounded, so a stalled source can't freeze the queue. Dex goes through a radio band-pass.
  - **Distinct voices:** Brian (Dex), Matilda (the anchor), Liam (the reporter), Laura (Rosa).
  - **Narration** (`src/ui/narration.ts`) is shared by the Dawn News and the new story intro. Each line is spoken, then the next follows; Next interrupts; the intro has Skip. With reduced motion all lines show at once and are spoken in order.
  - **During a Night,** the subtitle panel is a queue: Rosa's primer (first Night, from her first key press), her reaction at each milestone (at most one every 20 s, off with Broadcasts off), then Dex's segment. The music dips while anyone speaks.
- **Tests:**
  - A cache hit makes no provider call.
  - A cap, a 429 or an error is reported for fallback, and when live speech is capped the client plays the clip, or the browser voice for a line with no clip.
  - Only signed lines are voiced; bad input, no key, AI off and timeouts are handled; the LRU works.
  - Broadcast lines come back signed and verify.
  - E2E: the intro shows, is voiced from a clip and is skippable; the primer shows on Night 1; the clips are served.
- **Review fixes:**
  - **Stopping now cancels loading lines.** `stop()` bumps a generation token and aborts fetches in flight, so a line still loading or decoding never starts. Before, Skip pressed at once let Rosa's intro play over Night 1, and Next during live speech could overlap two voices.
  - **Signatures can't be farmed.** They expire on the hour a day later, are not issued to a caller over the Broadcast rate limit, and the speech endpoint caps provider calls at 20 a minute per IP and 60 per instance.
  - **The speech endpoint:**
    - It counts rate limits only on cache misses.
    - It accepts exactly its four query parameters, so junk parameters can't dodge the CDN cache key.
    - It sends `CDN-Cache-Control`.
    - It keys its cache on the full line rather than a 32-bit hash.
  - **The client voice:**
    - Playback is time-bounded and needs a running audio context.
    - Live speech backs off for a minute after a refusal.
    - The browser voice list is loaded on `voiceschanged`.
    - The subtitle queue survives a failed line.
  - **The rest:**
    - Escape skips the intro.
    - Leaving the ending stops its line.
    - The radio doesn't start with music and Broadcasts both off.
    - The "cap falls back" test now checks the backoff path properly.
- **Open (yours):**
  - The signing key couldn't be added from here (the permission check blocked it), so live speech answers "disabled" in production and the game uses clips plus browser speech.
  - Adding `BROADCAST_SIGNING_KEY` (a random secret) to Production and Preview turns live speech on, within the free tier's 5 requests a minute.
- **Known gaps:**
  - Templated lines (with places and cars) depend on live speech or the browser's voice, whose quality varies by system.
  - Volume controls come with ticket 18.
