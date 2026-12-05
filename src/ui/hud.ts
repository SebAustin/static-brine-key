import type { Snapshot } from '../sim';
import { nightClockLabel } from './night-clock';

export interface Hud {
  update(snapshot: Snapshot): void;
}

export function createHud(root: HTMLElement): Hud {
  const night = root.querySelector<HTMLElement>('[data-hud="night"]');
  const clock = root.querySelector<HTMLElement>('[data-hud="clock"]');
  const speed = root.querySelector<HTMLElement>('[data-hud="speed"]');
  if (!night || !clock || !speed) throw new Error('HUD markup is missing an element');

  let lastText = '';
  return {
    update(snapshot) {
      const text = `${snapshot.night}|${nightClockLabel(snapshot.nightProgress)}|${Math.round(Math.abs(snapshot.vehicle.speed) * 3.6)}`;
      if (text === lastText) return;
      lastText = text;
      night.textContent = `Night ${snapshot.night}`;
      clock.textContent = nightClockLabel(snapshot.nightProgress);
      speed.textContent = `${Math.round(Math.abs(snapshot.vehicle.speed) * 3.6)} km/h`;
    },
  };
}
