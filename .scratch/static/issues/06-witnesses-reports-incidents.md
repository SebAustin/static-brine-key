# 06: Witnesses, Reports and Incidents

**What to build:** When the Protagonist commits a crime (taking a vehicle, ramming, fleeing police) in sight of NPCs, they become Witnesses and file Reports describing the vehicle type, colour, outfit and place, sometimes wrongly. The player sees a witnessed indicator. Every crime is recorded as an Incident.

**Blocked by:** 04 On foot and taking vehicles, 05 Living streets

**Status:** ready-for-agent

- [ ] Witnesses are created only for NPCs with line of sight within range
- [ ] A Report records vehicle type, colour, outfit and District, each with a confidence that can be wrong
- [ ] An on-screen indicator shows when the player has been witnessed
- [ ] Incidents include the District, vehicle type and colour, outfit and Witness count
- [ ] Facade tests: a crime in full view produces a Report matching the vehicle; a crime with no NPCs nearby produces no Witnesses; a low-confidence Report can misreport the colour
