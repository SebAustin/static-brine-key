# 20: Submission kit

**What to build:** Everything the judges need: a README that explains how to run the game and lists every AI tool and model and what each one did, the decision records, the asset ledger, a screenshot suite, the PDF deck outline and the shot list for the video of up to 5 minutes.

**Blocked by:** 01 Skeleton Night, 02 Arcade driving, 03 Grey-box Brine Key, 04 On foot and taking vehicles, 05 Living streets, 06 Witnesses, Reports and Incidents, 07 Heat and police, 08 Going cold, 09 Getaway Job and money, 10 Snatch Job, 11 Tail Job, 12 Nights and The Debt, 13 Bot test runs, 14 Dawn News, end to end, 15 The Undertow live, 16 Voices, 17 Art pass, 18 Settings and accessibility, 19 Performance pass, 21 Grounded lighting and palette, 22 Ambient sound bed, 23 Weather

**Status:** done

- [x] The README covers how to run, the architecture (simulation core and presentation), testing, and an AI tools table (tool, model, what it did, where)
- [x] The README links the glossary, ADRs and asset ledger
- [x] The repo is public under MIT for code, and a secret scan finds no keys
- [x] The video shot list covers about 90 s of gameplay trailer, about 2.5 min of how it was built (including a live Broadcast reacting to a just-played Night and the bot test runs), and about 1 min of AI credits
- [x] The deck outline exists
- [x] The submission form fields are drafted: team name, project name and description

## Notes

### What was built

- **README:** a new opening with six screenshots, a "For judges" table mapping each of the four judging criteria to where its evidence is, a plain list of what is in the game (replacing the one-paragraph status line), "How AI is used" as two four-column tables (building the game, inside the game), and a new Testing section.
- **Screenshot suite:** eleven pictures in `docs/screenshots`, taken by `pnpm screenshots` with the seed, place, hour and Weather fixed, so they can be retaken after any change.
- **Deck outline:** `docs/submission/deck-outline.md`, twelve slides, each with its one point, its picture and the proof to cite.
- **Video shot list:** `docs/submission/video-shot-list.md`: 90 s of trailer, 2 min 30 s on how it was built (with the live Broadcast and the bot runs), 55 s of AI credits, and the URL switches to get each shot.
- **Form fields:** `docs/submission/form.md`: project name, tagline, links, a 60-word and a 200-word description.
- **Secret scan:** gitleaks over all 37 commits found nothing. Its one finding in the working folder is the local `.env.local`, which is git-ignored and was never committed.
- **Licence:** the repository is public and MIT.

### Found in the fact-check

A second agent checked every number, link and claim in these documents against the code. Counts, links, model names, controls and URL switches were right. It found six things wrong, all corrected:
- `?heat=` only works with `?seed=` or `?spawn=`; the shot list said it worked alone.
- A screenshot had been renamed in the script and the deck but not on disk.
- The documents said every ticket was reviewed. Reviews are recorded from ticket 07 onward; the wording now says that.
- The asset ledger credited the ticket 21 and 24 art to the wrong model and date.
- One video shot asked for a theft in the Marina on a seeded Night, but a seeded Night is always Night 1, when only the Motel Strip is open.
- The README listed four volume sliders in one place; there are five.

### Left for a person

- **The team name** is a suggestion only.
- **The video and the deck themselves** are not made: this ticket asked for the shot list and the outline. Two of the deck's slides need diagrams that do not exist yet.
- **Three video shots must be recorded with AI on**, which spends from the gateway's budget.

### Known gaps

- The "five-star search" screenshot shows full Heat with the police searching but no cruiser in frame; a chase with cruisers in shot has to come from a recording.
- The Dawn News screenshot is of a quiet Night (greeting, quiet line, weather line, sign-off), because the script does not commit crimes first.
- The submission form's actual fields were not checked against the hackathon's page; the drafts cover the three the ticket names plus the likely ones.
