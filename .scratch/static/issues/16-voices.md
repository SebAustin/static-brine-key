# 16: Voices

**What to build:** Broadcast lines are spoken: Dex Marlow and the Dawn News anchor through hosted text-to-speech via the same capped server, cached per line, with pre-recorded fallback clips. Rosa reacts briefly to big moments in her own voice, and the story intro is voiced.

**Blocked by:** 15 The Undertow live

**Status:** ready-for-agent

- [ ] Text-to-speech requests go through the capped server and identical lines are served from cache
- [ ] Fallback lines have pre-recorded clips so the game is fully voiced without live AI
- [ ] Dex, the anchor and Rosa each have a distinct voice
- [ ] The story intro introduces Rosa, The Debt and The Undertow, and can be skipped
- [ ] The control primer plays on the first Night
- [ ] Tests: a cache hit makes no provider call; a cap hit falls back to clips
