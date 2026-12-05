# 14: Dawn News, end to end

**What to build:** At the end of every Night the Dawn News plays as subtitled text, recapping that Night's actual Incidents. This ticket builds the Broadcast endpoint on Vercel: the Incident log goes in and checked JSON lines come out, generated through the Vercel AI Gateway with a hard spending cap, with guardrails and pre-written fallback lines (ADR-0002, ADR-0003, ADR-0006).

**Blocked by:** 06 Witnesses, Reports and Incidents, 12 Nights and The Debt

**Status:** ready-for-agent

- [ ] The client never calls an AI provider directly; all calls go through the Broadcast endpoint
- [ ] The endpoint takes the Incident log and Broadcast kind and returns ordered lines with speaker and text, plus a live/fallback flag
- [ ] Model calls go through the AI Gateway with a spending cap configured, using Claude Haiku 5.5
- [ ] A fixed system prompt enforces the Brine Key voice, PG-13, no real people or brands, and only the given Incidents
- [ ] Output is schema-validated and content-checked; any failure, timeout or cap hit returns fallback lines chosen by Incident type
- [ ] The Dawn News appears as subtitled text at the end of every Night
- [ ] Endpoint tests with the model stubbed: valid Incidents give valid lines; malformed output, timeout and cap hit each give fallback lines with the flag set
- [ ] The smoke test plays a Night end with AI disabled and sees fallback Dawn News
- [ ] Secrets live only in Vercel environment variables
