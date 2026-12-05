# 07: Heat and police

**What to build:** Fresh Reports raise Heat; police hunt vehicles and people that match active Reports, chase with deterministic game AI and try to box the Protagonist in. Breaking line of sight lets Heat cool. Arrest costs money and fails the current Job, but the Night goes on. No firearms (ADR-0004).

**Blocked by:** 06 Witnesses, Reports and Incidents

**Status:** done

- [x] Heat is derived from fresh Reports and Incident severity and decays out of police sight
- [x] Police count and aggression scale with Heat
- [x] Police only pursue on sight when the player matches an active Report or is seen committing a crime
- [x] Being boxed in and held still for a set time is an arrest: money is deducted and an arrest Incident is emitted
- [x] The Heat display uses shape and colour, never colour alone
- [x] Facade tests: a matching vehicle is pursued and a non-matching one is not; Heat returns to zero after staying out of sight long enough; an arrest deducts money

## Comments

- 2026-12-05: Done. Heat 0–100 (5 levels, chevrons by shape + colour), rises by crime severity (more if police saw it), holds while she is in police sight, cools 20 s after the last alert. Police: patrol like traffic; search last known position with sirens on shortest road paths; in pursuit, units with line of sight drive straight at her and box her in (ahead/sides/behind), others race along roads. Pursue only on a match with an active Report (vehicle when driving, outfit on foot) or a crime they see. Arrest: boxed and nearly still for 2.5 s while wanted → fine (capped at her money), arrest Incident, Heat reset, units at the scene leave, 30 s grace. Police shoves never count as her rams.
- Review fixes: units no longer park on her after an arrest; box-in requires a recent sighting of a matching suspect; on-foot arrest uses her real speed; out of sight, pursuers go to her last seen position. Known gap: the "never arrested in a non-matching car" test passes on the straight test street even with the old rule (search units leave toward the road's end nodes), so that rule is guarded by code review rather than by a failing test.
