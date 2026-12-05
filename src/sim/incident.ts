/**
 * An Incident is a recorded fact about something the Protagonist did during a Night.
 * Incidents are the only source material for Broadcasts (see GLOSSARY.md).
 * The concrete kinds arrive with ticket 06; the skeleton never emits one.
 */
export interface Incident {
  readonly kind: string;
  readonly tick: number;
}
