# 14: Dawn News, end to end

**What to build:** At the end of every Night the Dawn News plays as subtitled text, recapping that Night's actual Incidents. This ticket builds the Broadcast endpoint on Vercel: the Incident log goes in and checked JSON lines come out, generated through the Vercel AI Gateway with a hard spending cap, with guardrails and pre-written fallback lines (ADR-0002, ADR-0003, ADR-0006).

**Blocked by:** 06 Witnesses, Reports and Incidents, 12 Nights and The Debt

**Status:** done (live model calls need AI Gateway credit; see Comments)

- [x] The client never calls an AI provider directly; all calls go through the Broadcast endpoint
- [x] The endpoint takes the Incident log and Broadcast kind and returns ordered lines with speaker and text, plus a live/fallback flag
- [ ] Model calls go through the AI Gateway with a spending cap configured, using Claude Haiku 5.5
- [x] A fixed system prompt enforces the Brine Key voice, PG-13, no real people or brands, and only the given Incidents
- [x] Output is schema-validated and content-checked; any failure, timeout or cap hit returns fallback lines chosen by Incident type
- [x] The Dawn News appears as subtitled text at the end of every Night
- [x] Endpoint tests with the model stubbed: valid Incidents give valid lines; malformed output, timeout and cap hit each give fallback lines with the flag set
- [x] The smoke test plays a Night end with AI disabled and sees fallback Dawn News
- [x] Secrets live only in Vercel environment variables

## Comments

- 2026-12-06: Built. `src/broadcast/`:
  - `request.ts`: the wire format, enums and numbers only, validated field by field, at most 300 Incidents.
  - `lines.ts`: facts derived from the request, then the content check. It checks the schema, 3–7 lines of at most 220 characters, a banned-word list (profanity, firearms, real brands and places), links and handles, and numbers that aren't in the facts.
  - `fallback.ts`: deterministic pre-written lines chosen by Incident kind, each using that Incident's own place and car.
  - `handler.ts`: the endpoint logic, with the model injected as `generate`. It holds the fixed system prompt, and a timeout that aborts the call.
  - `client.ts`: `toWire` and `requestBroadcast`, which falls back locally whenever the endpoint can't answer.
- `api/broadcast.ts` (the Vercel Function) calls `generateText` with `anthropic/claude-haiku-5.5` through the AI Gateway. It has no retries, an 8 s timeout and a 64 KB body limit. It rate-limits to 6 requests a minute per IP and 120 a minute per instance. `BROADCAST_AI=off` is a kill switch, and a fallback's reason is logged on the server only.
- The game: a `#news` screen at every dawn, before the summary. Lines appear every 3.5 s, Next hurries them, and under reduced motion they show all at once. A Live / Pre-written badge shows which kind aired. A final bulletin follows on the ending screen. `?ai=off` skips the network.
- Tests: `tests/broadcast` covers valid lines; malformed JSON, wrong shape, a banned word or an invented number; a timeout (the call is aborted); a cap error; a generic error; disabled; and the client's offline fallback. The e2e tests see the pre-written Dawn News at every dawn, and with `?ai=off` they check that no request reaches `/api/`.
- **Spending cap and the open item.** The hard cap is the AI Gateway's prepaid credit with auto top-up off. The account has no credit yet. A live call returned 403 ("Free tier users do not have access to this model"), so the endpoint correctly airs the pre-written lines with reason `cap`. A free-tier model, used only as a probe, produced lines that passed the content check. Until credit is added, every Dawn News is pre-written. Adding credit needs no code change.
- Review fixes:
  - The client brings every request into range before sending it. The case found was a Free Night past 999. A request that is still refused airs the quiet-Night lines, and a failure at dawn goes straight to the summary, so dawn can't freeze.
  - The news screen opens at once as "Tuning in". Lines go in only once it is showing, so screen readers announce them; the dialog is described by its list.
  - Continue keeps its grace period under reduced motion.
  - The banned-word check catches inflections and compounds ("gunman", "shitty") and more weapon words.
  - Spelled-out numbers are held to the facts, like digits.
  - The endpoint rate-limits only valid requests, reads `x-real-ip`, and no longer clears every caller's window when its table fills.
  - A dawn's news never carries the ending, so Free Nights don't repeat the finale. The ending's own bulletin shows its closing line.
  - Failed Jobs get a fallback line.
  - Space presses a focused button on a showing screen instead of being swallowed as the handbrake.
- Known gaps: the rate limit is per function instance, not global, so the Gateway credit is the real cap. The news dialog, like the other overlays, does not trap focus.
