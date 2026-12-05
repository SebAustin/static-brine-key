# 11: Tail Job

**What to build:** A Tail asks the player to follow a target vehicle to its destination without being spotted: too close and the target becomes suspicious, too far and it's lost.

**Blocked by:** 09 Getaway Job and money

**Status:** ready-for-agent

- [ ] The target drives a seeded route with deterministic behaviour
- [ ] A suspicion meter rises when the player is too close or in clear view for too long
- [ ] The Job fails if suspicion maxes out or the target is lost for too long
- [ ] Facade tests: following at a sensible distance succeeds; tailgating raises suspicion to failure
