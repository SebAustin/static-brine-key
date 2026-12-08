# Coding standards

For reviewers. These are the judgement calls no test makes; anything a test can check is a test (see `tests/architecture.test.ts`, `tests/docs.test.ts`). Each rule names the bug that earned it.

## What the player sees

- **Light is not an object.** Anything meant to read as light (a beam, a lamp head, a sign, a flame) is unlit, is not tone mapped, and says whether it shows through fog. A lit, tone-mapped beam goes grey on a dark street: the Job beams did.
- **Whatever presentation places, check against the island.** Lamps, props and Landmarks are placed by render code from the layout. Ask where each one stands relative to every road, the water and the buildings, and expect a test. Fifty lamps stood in roads and water with no test to say so.
- **Text on a sign is read from both sides.** A double-sided plane mirrors its text from behind.
- **A part that leans, turns or points has a direction.** Check the sign of every rotation against a picture: legs that spread instead of meeting, an axle along the wrong axis and people leaning sideways were all found by eye.
- **Shared, module-level materials and geometries are disposed at dawn and used again the next Night.** That is safe only if nothing holds a reference to the GPU side of them.

## What the player hears

- **Every sound has a level a person has heard, or a note that nobody has.** Measured loudness shows a sound is audible, not that it is right.

## The simulation

- **Presentation reads the simulation; it never feeds it.** Weather, lamps, Landmarks and sound change nothing the simulation computes. A change that could is a design decision, not a detail.
- **A new source of randomness has its own generator.** Drawing from the Night's stream changes every seeded Night and every bot result.

## Words

- **Use the glossary's words** (`GLOSSARY.md`), in code, comments, tests and documents.
- **Names on signs, in prompts and in pre-written lines are invented.** No real brand, business, person, city or state.
- **A number in a document is a claim.** Say where it came from, or leave it out. Six wrong ones reached the submission documents.

## Reporting

- **A ticket's notes say what was not verified,** in the same place as what was. "Judged from two screenshots" and "nobody has listened to this" are findings, not confessions.
