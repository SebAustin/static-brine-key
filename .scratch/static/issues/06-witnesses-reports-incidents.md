# 06: Witnesses, Reports and Incidents

**What to build:** When the Protagonist commits a crime (taking a vehicle, ramming, fleeing police) in sight of NPCs, they become Witnesses and file Reports describing the vehicle type, colour, outfit and place, sometimes wrongly. The player sees a witnessed indicator. Every crime is recorded as an Incident.

**Blocked by:** 04 On foot and taking vehicles, 05 Living streets

**Status:** done

- [x] Witnesses are created only for NPCs with line of sight within range
- [x] A Report records vehicle type, colour, outfit and District, each with a confidence that can be wrong
- [x] An on-screen indicator shows when the player has been witnessed
- [x] Incidents include the District, vehicle type and colour, outfit and Witness count
- [x] Facade tests: a crime in full view produces a Report matching the vehicle; a crime with no NPCs nearby produces no Witnesses; a low-confidence Report can misreport the colour

## Comments

- 2026-12-05: Done. Crimes: taking a vehicle, ramming. Witnesses = pedestrians and traffic drivers within 40 m with line of sight (Rapier ray vs static colliders only). Reports carry type, colour and outfit, each with a confidence from distance and darkness; unsure Witnesses can be wrong (seeded). Outfit only seen on foot or within 12 m through a windscreen. Pedestrian Witnesses run. HUD "Seen" badge (eye + word). Review: ram attribution now needs chassis contact and her doing the closing, one Incident per pair per 5 s; Reports bounded with stable ids. Being rammed by police is tested in ticket 07.
