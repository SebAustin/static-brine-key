# 15: The Undertow live

**What to build:** During the Night, The Undertow plays original music, and Dex Marlow breaks in at natural moments (after a Job, after a chase) to comment on what the Protagonist just did, using the same Broadcast endpoint and fallbacks.

**Blocked by:** 14 Dawn News, end to end

**Status:** ready-for-agent

- [ ] Segments trigger on Incident milestones and are rate-limited per Night
- [ ] Generation starts early enough that a segment is usually ready when needed; if not, a fallback plays
- [ ] About six original music tracks stream in after first play, and their licences are logged in the asset ledger
- [ ] A Broadcasts off toggle leaves music only
- [ ] All segments are subtitled
- [ ] Tests: milestone Incidents trigger a segment request; the rate limit is respected; Broadcasts off suppresses requests
