# 09: Getaway Job and money

**What to build:** The player picks up a Getaway from a marker: collect a crew at a building, then shake off the police and reach a safe drop-off. This ticket also builds the Job framework every Job uses: markers, clear success and failure, payout toward money, and a clean-work bonus for few Witnesses and low Heat.

**Blocked by:** 07 Heat and police

**Status:** ready-for-agent

- [ ] Jobs are offered via map markers, and accepting one shows its objective on screen
- [ ] A Getaway succeeds on reaching the drop-off with Heat cooled, and fails if the crew vehicle is wrecked or the Protagonist is arrested
- [ ] Success pays money plus a clean-work bonus; failure costs time or Heat but does not end the Night
- [ ] Job start, completion and failure each emit an Incident
- [ ] Job locations and details vary by seed
- [ ] Facade tests: a scripted successful Getaway increases money; an arrest mid-Job fails it
