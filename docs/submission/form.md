# Submission form: drafted fields

Drafts to paste into the hackathon's submission form. Fields marked **yours** need a decision or a detail only you have.

| Field | Draft |
|---|---|
| **Project name** | Static |
| **Team name** | **Yours.** Suggestion: "KBRN 66.6" (the game's pirate station). A solo entry can also use your own name. |
| **Tagline** (one line) | A crime caper on Brine Key, where the city talks back. |
| **Play link** | https://static-brine-key.vercel.app |
| **Source link** | https://github.com/SebAustin/static-brine-key |
| **Video link** | **Yours**, once recorded from [video-shot-list.md](video-shot-list.md). |
| **Deck** | **Yours**, once built from [deck-outline.md](deck-outline.md) and exported to PDF. |
| **Licence** | MIT for code; assets as listed in ASSETS.md. |

## Description, short (about 60 words)

Static is a 3D crime sandbox that runs in a browser tab. You play a former pirate-radio DJ with five Nights to repay a debt on a Gulf Coast island. Witnesses describe your car and clothes to the police, and you lose them by changing both. The radio station you used to host narrates what you actually did, live, and reads it back at dawn.

## Description, long (about 200 words)

Static is an original 3D crime sandbox set on Brine Key, a fictional Gulf Coast barrier island, playable for free in a desktop browser with nothing to install.

You are Rosa "Static" Quintero, a former late-night DJ with five Nights to repay $6,000. You drive, walk, take cars and run three kinds of Job: Getaways, Snatches and Tails. There are no guns. The danger is being seen: anyone who watches a crime becomes a Witness and files a Report describing your vehicle, its colour and your clothes, sometimes wrongly. Police hunt the description, so a respray or a change of jacket makes the trail go cold.

The city talks back. Every crime is logged as an Incident, and a language model turns that log into radio: Dex Marlow, your old co-host, breaks into the music to comment on what you just did, and the Dawn News recaps the whole Night. The model writes words only, from checked facts, behind a spending cap, and pre-written lines take over whenever it is unavailable, so the game plays the same either way.

The simulation is deterministic and separate from the presentation, which is how scripted bots can play whole five-Night campaigns in tests. Every line of code was written with coding agents.

## Answers the form may ask for

- **How was AI used?** See "How AI is used" in the README: Claude Code wrote the design documents, the code and the tests; ElevenLabs recorded the fixed voice lines; in the game, Claude Haiku writes the Broadcasts and ElevenLabs speaks them.
- **What is original?** The island, its Districts and Landmarks, the characters, the music (composed as data and synthesised in the browser), the vehicles and people (built in code) and every name on every sign. Nothing is taken from another game. Brine Key is modelled on a real kind of place, never on another game's map (ADR-0007).
- **What does a judge need?** A desktop browser. No account, no payment, no download.
