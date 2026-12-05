# 07: Heat and police

**What to build:** Fresh Reports raise Heat; police hunt vehicles and people that match active Reports, chase with deterministic game AI and try to box the Protagonist in. Breaking line of sight lets Heat cool. Arrest costs money and fails the current Job, but the Night goes on. No firearms (ADR-0004).

**Blocked by:** 06 Witnesses, Reports and Incidents

**Status:** ready-for-agent

- [ ] Heat is derived from fresh Reports and Incident severity and decays out of police sight
- [ ] Police count and aggression scale with Heat
- [ ] Police only pursue on sight when the player matches an active Report or is seen committing a crime
- [ ] Being boxed in and held still for a set time is an arrest: money is deducted and an arrest Incident is emitted
- [ ] The Heat display uses shape and colour, never colour alone
- [ ] Facade tests: a matching vehicle is pursued and a non-matching one is not; Heat returns to zero after staying out of sight long enough; an arrest deducts money
