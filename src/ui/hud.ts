import type { Snapshot } from '../sim';
import { districtLabel } from './map-projection';
import { nightClockLabel } from './night-clock';

export interface Hud {
  update(snapshot: Snapshot): void;
}

export function createHud(root: HTMLElement): Hud {
  const night = root.querySelector<HTMLElement>('[data-hud="night"]');
  const clock = root.querySelector<HTMLElement>('[data-hud="clock"]');
  const speed = root.querySelector<HTMLElement>('[data-hud="speed"]');
  const district = root.querySelector<HTMLElement>('[data-hud="district"]');
  if (!night || !clock || !speed || !district) throw new Error('HUD markup is missing an element');

  let lastText = '';
  return {
    update(snapshot) {
      const text = `${snapshot.night}|${nightClockLabel(snapshot.nightProgress)}|${Math.round(Math.abs(snapshot.vehicle.speed) * 3.6)}|${snapshot.district}`;
      if (text === lastText) return;
      lastText = text;
      night.textContent = `Night ${snapshot.night}`;
      clock.textContent = nightClockLabel(snapshot.nightProgress);
      speed.textContent = `${Math.round(Math.abs(snapshot.vehicle.speed) * 3.6)} km/h`;
      district.textContent = districtLabel(snapshot.district);
    },
  };
}
