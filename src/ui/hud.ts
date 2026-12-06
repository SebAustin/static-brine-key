import type { Snapshot } from '../sim';
import { heatMeter, moneyLabel } from './heat-meter';
import { districtLabel } from './map-projection';
import { nightClockLabel } from './night-clock';
import { jobPanel, jobResultLine } from './job-panel';
import { debtLabel } from './night-panel';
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
  const money = root.querySelector<HTMLElement>('[data-hud="money"]');
  const debt = root.querySelector<HTMLElement>('[data-hud="debt"]');
  const heat = root.querySelector<HTMLElement>('#heat');
  const heatLabel = root.querySelector<HTMLElement>('[data-hud="heat-label"]');
  const boxed = root.querySelector<HTMLElement>('[data-hud="boxed"]');
  const chevrons = [...root.querySelectorAll<SVGElement>('#heat .chevrons svg')];
  const job = root.querySelector<HTMLElement>('#job');
  const jobTitle = root.querySelector<HTMLElement>('[data-hud="job-title"]');
  const jobObjective = root.querySelector<HTMLElement>('[data-hud="job-objective"]');
  const jobProgress = root.querySelector<HTMLElement>('[data-hud="job-progress"]');
  const jobResult = root.querySelector<HTMLElement>('[data-hud="job-result"]');
  if (
    !night || !clock || !speed || !district || !prompt || !seen || !money || !heat || !heatLabel || !boxed ||
    !job || !jobTitle || !jobObjective || !jobProgress || !jobResult || !debt
  ) {
    throw new Error('HUD markup is missing an element');
  }

  let lastText = '';
  return {
    update(snapshot) {
      const kmh = snapshot.vehicle ? `${Math.round(Math.abs(snapshot.vehicle.speed) * 3.6)} km/h` : '';
      const hint = interactionPrompt(snapshot.interaction, snapshot.vehicles);
      const meter = heatMeter(snapshot.heat);
      const boxing = Math.round(snapshot.arrestProgress * 20);
      const panel = jobPanel(snapshot.job);
      const meterValue = panel?.progress ?? panel?.suspicion ?? null;
      const boarding = meterValue === null ? -1 : Math.round(meterValue * 20);
      const result = jobResultLine(snapshot.lastJobResult, snapshot.tick);
      const text = `${snapshot.night}|${nightClockLabel(snapshot.nightProgress)}|${kmh}|${snapshot.district}|${hint}|${snapshot.witnessed}|${meter.filled}${meter.tone}|${boxing}|${snapshot.money}|${snapshot.debt}|${snapshot.nightsLeft}|${panel?.title}|${panel?.objective}|${boarding}|${result}`;
      if (text === lastText) return;
      lastText = text;
      night.textContent = `Night ${snapshot.night}`;
      clock.textContent = nightClockLabel(snapshot.nightProgress);
      speed.textContent = kmh;
      prompt.textContent = hint;
      prompt.hidden = hint === '';
      seen.hidden = !snapshot.witnessed;
      money.textContent = moneyLabel(snapshot.money);
      debt.textContent = debtLabel(snapshot.debt, snapshot.nightsLeft, snapshot.freeNight);
      heat.dataset.tone = meter.tone;
      heatLabel.textContent = meter.label;
      heat.setAttribute('aria-label', meter.filled > 0 ? `Heat ${meter.filled} of 5, ${meter.label}` : 'No Heat');
      chevrons.forEach((chevron, i) => chevron.classList.toggle('on', i < meter.filled));
      boxed.hidden = boxing === 0;
      boxed.style.setProperty('--progress', `${boxing * 5}%`);
      district.textContent = districtLabel(snapshot.district);
      job.hidden = panel === null;
      jobTitle.textContent = panel?.title ?? '';
      jobObjective.textContent = panel?.objective ?? '';
      jobProgress.hidden = boarding < 0;
      jobProgress.style.setProperty('--progress', `${Math.max(0, boarding) * 5}%`);
      jobProgress.dataset.tone = panel?.suspicion === null || panel?.suspicion === undefined ? '' : 'suspicion';
      jobResult.hidden = result === null;
      jobResult.textContent = result ?? '';
      jobResult.dataset.outcome = snapshot.lastJobResult?.outcome ?? '';
    },
  };
}
