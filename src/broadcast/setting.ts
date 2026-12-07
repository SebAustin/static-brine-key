/**
 * Brine Key's local colour: the Landmarks and invented businesses a voice on the island would
 * mention without thinking (see GLOSSARY.md, Landmark). Every name here is made up; no real brand,
 * business, person or state appears. The live prompts are given this list and told to invent no
 * others, and the pre-written lines draw from it, so both voices describe the same town.
 */
export const LOCAL_COLOUR: Readonly<Record<string, readonly string[]>> = {
  'the Marina': ['down by the shrimp docks', 'past the Tidewater Ice house', 'within sight of the lighthouse'],
  'the Motel Strip': ['along the seawall', 'under the lights of Pelican Pier', 'in sight of the big wheel'],
  'the Causeway': ['under the refinery flares', 'out where the bridge meets the bay', 'below the KBRN mast'],
  'the Backroads': ['out past Muddy\'s Bait', 'among the stilt houses', 'down a shell road in the marsh'],
};

/** One sentence for a prompt: what the island is like and which local details may be used. */
export const SETTING_PROMPT =
  'Setting: a humid Gulf Coast barrier island. Local details you may use for colour, and no others: ' +
  'the seawall, Pelican Pier and its big wheel (Motel Strip); the shrimp docks, the Tidewater Ice house and the lighthouse (Marina); ' +
  'the refinery flares across the bay and the KBRN mast (Causeway); the stilt houses and Muddy\'s Bait shop (Backroads); ' +
  'the heat, the humidity, the salt air, shrimp season. Use at most one such detail per line, and only for the district the facts name.';

/** A local detail for `where` ("the Marina"), or '' when the place isn't one of the four Districts. */
export function localDetail(where: string | null, salt: number): string {
  const options = where ? LOCAL_COLOUR[where] : undefined;
  if (!options) return '';
  // An unusable salt still gets a detail: the first.
  const index = Number.isFinite(salt) ? Math.abs(Math.trunc(salt)) % options.length : 0;
  return options[index]!;
}
