import type { Incident } from './incident';
import { sanitizeInput, type PlayerInput } from './input';
import { brineKey } from './brine-key/generate';
import type { InteractionOffer } from './interaction';
import { abandonAtDawn, jobView, type JobOffer, type JobResult, type JobSite, type JobView } from './jobs';
import { viewOf, type PedestrianView } from './pedestrians';
import type { PopulationOptions } from './population';
import type { Report } from './witnesses';
import { activeReports, matchesReport, type HeatView } from './heat';
import { arrestProgress, heatView } from './law';
import type { PoliceView } from './police';
import type { District, Spawn, WorldLayout } from './layout';
import type { ProtagonistState } from './protagonist';
import { assertPhysicsLoaded, initPhysics } from './physics';
import { assertValidSave, isFreeNight, nightsLeft, type Save } from './save';
import { nightLayout, unlocksFor } from './unlocks';
import type { VehicleState } from './vehicle';
import { rainAt, weatherFor, weatherOf, type Weather, type WeatherKind } from './weather';
import { createWorld, SEEN_FLAG_TICKS, elapsedSeconds, nightProgress, stepWorld, type StartingVehicle, type WorldState } from './world';

/** Load everything the simulation needs (the physics engine). Await once before createSimulation(). */
export async function initSimulation(): Promise<void> {
  await initPhysics();
}

/** What the presentation layer (and tests) may read about the world after a tick. */
export interface Snapshot {
  readonly tick: number;
  readonly night: number;
  readonly elapsedSeconds: number;
  /** 0 at dusk, 1 at dawn. */
  readonly nightProgress: number;
  /** Tonight's Weather, and how hard it is raining right now (0 dry, 1 the squall at its height). */
  readonly weather: Weather;
  readonly rain: number;
  /** Where the Protagonist is, and whether she is driving or on foot. */
  readonly protagonist: ProtagonistState;
  /** The vehicle she is driving, or null while she is on foot. */
  readonly vehicle: VehicleState | null;
  /** Every vehicle in the world, including hers. */
  readonly vehicles: readonly VehicleState[];
  /** People on the pavements nearby. */
  readonly pedestrians: readonly PedestrianView[];
  /** What pressing interact would do now (get in, take a vehicle), or null. */
  readonly interaction: InteractionOffer;
  /** The District the Protagonist is in, or null off the island. */
  readonly district: District | null;
  /** Every Report Witnesses have filed this Night, each marked stale once it no longer describes her. */
  readonly reports: readonly ReportView[];
  /** True for a few seconds after someone sees her commit a crime. */
  readonly witnessed: boolean;
  /** How hard the police are hunting her. */
  readonly heat: HeatView;
  /** Every police unit nearby and what it is doing. */
  readonly police: readonly PoliceView[];
  /** 0 to 1: how close police are to arresting her (boxed in). */
  readonly arrestProgress: number;
  /** Her money right now. */
  readonly money: number;
  /** Jobs on offer at markers (none while she is on one). */
  readonly jobOffers: readonly JobOffer[];
  /** The Job she is on, with its current objective, or null. */
  readonly job: JobView | null;
  /** How her last Job went, for on-screen feedback. */
  readonly lastJobResult: JobResult | null;
  /** What she still owes on The Debt (as of the start of this Night). */
  readonly debt: number;
  /** Nights left to repay it, this one included; 0 in Free Nights. */
  readonly nightsLeft: number;
  /** True once The Debt is repaid: an endless Free Night with no deadline. */
  readonly freeNight: boolean;
  /** The last tick a sighting, crime or alarm restarted the Heat cool-down (for checks and tools). */
  readonly heatAlertTick: number;
  /** True from dawn on: the Night is over and should be ended (`endNight`). */
  readonly dawn: boolean;
  /** Districts barricaded tonight. */
  readonly closedDistricts: readonly District[];
  /** How the Night has gone, for the dawn summary. */
  readonly stats: NightSummary;
}

/** The dawn summary: money earned (net of fines and spending), Jobs done and failed, peak Heat, arrests. */
export interface NightSummary {
  readonly moneyEarned: number;
  readonly jobsCompleted: number;
  readonly jobsFailed: number;
  readonly peakHeat: number;
  readonly arrests: number;
}

/** What a finished Night hands back: the save for the next Night and every Incident not yet drained. */
export interface NightResult {
  readonly save: Save;
  readonly incidents: readonly Incident[];
}

export interface SimulationOptions {
  readonly seed: number;
  readonly save: Save;
  /** The static world to build. Defaults to Brine Key; tests pass smaller layouts. */
  readonly layout?: WorldLayout;
  /** Where the Protagonist starts. Defaults to a seeded spawn. Mainly for tests. */
  readonly spawn?: Spawn;
  /** The vehicle she starts in. Defaults to her own teal hatchback. Mainly for tests. */
  readonly startingVehicle?: StartingVehicle;
  /** Explicit traffic and pedestrians, or none (`ambient: false`). Mainly for tests. */
  readonly population?: PopulationOptions;
  /** Fixed Job sites instead of seeded offers. Mainly for tests. */
  readonly jobs?: readonly JobSite[];
  /** A shorter Night, in seconds, for bot runs (the game always uses NIGHT_SECONDS). */
  readonly nightSeconds?: number;
  /** Start at this Heat, alerted at her start point. For measuring and filming at peak Heat. */
  readonly startingHeat?: number;
  /** This Weather instead of the seed's. For tests and filming. */
  readonly weather?: WeatherKind;
}

/**
 * The single public interface of the simulation core (ADR-0005) and the main test seam.
 * Everything the game does must be reachable through these five operations.
 */
export interface Simulation {
  /** Advance the world by one fixed tick using this tick's player input. */
  tick(input: PlayerInput): void;
  /** An immutable view of the world as of the last tick. */
  snapshot(): Snapshot;
  /** Incidents produced since the previous drain, oldest first. */
  drainIncidents(): readonly Incident[];
  /**
   * Finish the Night. Returns the save for the next Night plus any Incidents not yet drained,
   * so nothing from the final ticks is lost. Only snapshot() may be called afterwards.
   */
  endNight(): NightResult;
  /**
   * Release the physics engine's memory without finishing the Night (e.g. a test or bot run that is
   * abandoned). Safe to call more than once, and after endNight(). Only snapshot() works afterwards.
   */
  dispose(): void;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** A Report as the HUD and Broadcast see it. */
export type ReportView = Report & {
  /** True once it has expired, been settled by an arrest, or no longer matches her vehicle, paint or clothes. */
  readonly stale: boolean;
};

function reportViews(world: WorldState, vehicle: VehicleState | null): ReportView[] {
  const active = new Set(activeReports(world.reports, world.tick, world.law.settledAt));
  return world.reports.map((r) => ({ ...r, stale: !active.has(r) || !matchesReport(world.protagonist, vehicle, [r]) }));
}

function toSnapshot(world: WorldState, save: Save, layout: WorldLayout, weather: Weather): Snapshot {
  const vehicle =
    world.protagonist.mode === 'driving'
      ? (world.vehicles.find((v) => v.id === (world.protagonist as { vehicleId: number }).vehicleId) ?? null)
      : null;
  return deepFreeze({
    tick: world.tick,
    night: world.night,
    elapsedSeconds: elapsedSeconds(world),
    nightProgress: nightProgress(world),
    weather,
    rain: rainAt(weather, nightProgress(world)),
    protagonist: world.protagonist,
    vehicle,
    vehicles: world.vehicles,
    pedestrians: world.pedestrians.map(viewOf),
    interaction: world.interaction,
    district: world.district,
    reports: reportViews(world, vehicle),
    witnessed: world.tick - world.lastWitnessedTick <= SEEN_FLAG_TICKS,
    heat: heatView(world.law),
    police: world.law.police.map((p) => ({ vehicleId: p.vehicleId, mode: p.mode })),
    arrestProgress: arrestProgress(world.law),
    money: world.law.money,
    jobOffers: world.jobs.active ? [] : world.jobs.offers,
    job: jobView(world.jobs, world.protagonist, world.vehicles, world.law.heat),
    lastJobResult: world.jobs.lastResult,
    debt: save.debt,
    nightsLeft: nightsLeft(save),
    freeNight: isFreeNight(save),
    heatAlertTick: world.law.lastAlertTick,
    dawn: nightProgress(world) >= 1,
    closedDistricts: layout.closedDistricts ?? [],
    stats: {
      moneyEarned: world.law.money - world.stats.startMoney,
      jobsCompleted: world.stats.jobsCompleted,
      jobsFailed: world.stats.jobsFailed,
      peakHeat: Math.round(world.stats.peakHeat),
      arrests: world.stats.arrests,
    },
  });
}

export function createSimulation({ seed, save, layout, spawn, startingVehicle, population, jobs, nightSeconds, startingHeat, weather: chosenWeather }: SimulationOptions): Simulation {
  assertPhysicsLoaded();
  const weather = chosenWeather ? weatherOf(chosenWeather) : weatherFor(seed, save.night);
  if (!Number.isFinite(seed)) throw new Error(`Invalid seed: ${String(seed)}`);
  assertValidSave(save);
  if (nightSeconds !== undefined && !(nightSeconds > 0 && Number.isFinite(nightSeconds))) {
    throw new Error(`Invalid nightSeconds: ${String(nightSeconds)}`);
  }
  // Defensive copy: the caller may mutate their object after handing it over.
  const startingSave: Save = Object.freeze({ ...save });

  // The island as it stands tonight: Districts not yet open are barricaded (see unlocks.ts).
  const unlocks = unlocksFor(startingSave.night);
  const tonight = nightLayout(layout ?? brineKey(), unlocks);
  const created = createWorld(seed, startingSave.night, tonight, {
    money: startingSave.money,
    jobKinds: unlocks.jobs,
    upgrades: startingSave.upgrades,
    ...(spawn ? { spawn } : {}),
    ...(startingVehicle ? { startingVehicle } : {}),
    ...(population ? { population } : {}),
    ...(jobs ? { jobs } : {}),
    ...(nightSeconds ? { nightSeconds } : {}),
    ...(startingHeat ? { startingHeat } : {}),
  });
  const scene = created.scene;
  let world = created.state;
  let current = toSnapshot(world, startingSave, tonight, weather);
  let ended = false;

  const assertRunning = (): void => {
    if (ended) throw new Error('This Night has ended; start a new simulation.');
  };
  const release = (): void => {
    if (ended) return;
    ended = true;
    scene.world.free();
  };

  return {
    tick(input) {
      assertRunning();
      world = stepWorld(world, scene, sanitizeInput(input));
      current = toSnapshot(world, startingSave, tonight, weather);
    },
    snapshot() {
      return current;
    },
    drainIncidents() {
      assertRunning();
      const drained = deepFreeze([...world.pendingIncidents]);
      world = { ...world, pendingIncidents: [] };
      return drained;
    },
    endNight() {
      assertRunning();
      const dawn = abandonAtDawn(world.jobs, { tick: world.tick, layout: scene.layout, protagonist: world.protagonist, vehicles: world.vehicles });
      world = { ...world, jobs: dawn.jobs, pendingIncidents: [...world.pendingIncidents, ...dawn.incidents] };
      const incidents = deepFreeze([...world.pendingIncidents]);
      world = { ...world, pendingIncidents: [] };
      release();
      const nextSave: Save = { ...startingSave, night: startingSave.night + 1, money: world.law.money };
      assertValidSave(nextSave);
      return deepFreeze({ save: nextSave, incidents });
    },
    dispose() {
      release();
    },
  };
}
