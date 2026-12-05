import type { Snapshot } from '../sim';
import { districtLabel } from './map-projection';
import { nightClockLabel } from './night-clock';
import { interactionPrompt } from './prompt';

export interface Hud {
  update(snapshot: Snapshot): void;
}

export function createHud(root: HTMLElement): Hud {
  const night = root.querySelector<HTMLElement>('[data-hud="night"]');
  const clock = root.querySelector<HTMLElement>('[data-hud="clock"]');
  const speed = root.querySelector<HTMLElement>('[data-hud="speed"]');
  const district = root.querySelector<HTMLElement>('[data-hud="district"]');
  const prompt = root.querySelector<HTMLElement>('[data-hud="prompt"]');
  const seen = root.querySelector<HTMLElement>('[data-hud="seen"]');
  if (!night || !clock || !speed || !district || !prompt || !seen) throw new Error('HUD markup is missing an element');

  let lastText = '';
  return {
    update(snapshot) {
      const kmh = snapshot.vehicle ? `${Math.round(Math.abs(snapshot.vehicle.speed) * 3.6)} km/h` : '';
      const hint = interactionPrompt(snapshot.interaction, snapshot.vehicles);
      const text = `${snapshot.night}|${nightClockLabel(snapshot.nightProgress)}|${kmh}|${snapshot.district}|${hint}|${snapshot.witnessed}`;
      if (text === lastText) return;
      lastText = text;
      night.textContent = `Night ${snapshot.night}`;
      clock.textContent = nightClockLabel(snapshot.nightProgress);
      speed.textContent = kmh;
      prompt.textContent = hint;
      prompt.hidden = hint === '';
      seen.hidden = !snapshot.witnessed;
      district.textContent = districtLabel(snapshot.district);
    },
  };
}
