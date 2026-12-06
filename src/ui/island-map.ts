import type { District, Service, Snapshot, WorldLayout } from '../sim';
import { arrowAngle, districtLabel, mapProjection, type MapProjection } from './map-projection';

const LAND: Record<District, string> = {
  marina: '#4b6670',
  'motel-strip': '#55506a',
  causeway: '#55664f',
  backroads: '#4f5c40',
};
const SEA = '#12475a';
const WATER = '#1f7f9c';
const ROAD: Record<string, string> = { asphalt: '#e8dccf', dirt: '#b08a63', bridge: '#ffffff' };
const BLOCK = 'rgb(20 24 30 / 45%)';
const PLAYER = '#ff6b9a';
/** Respray shops are amber squares, wardrobe stashes violet circles, on both maps. */
const SERVICE_COLOUR: Record<Service['kind'], string> = { respray: '#ffb347', wardrobe: '#b98cff' };
/** Jobs: offers are diamonds, the current objective a ring (the HUD's Job colour). */
const JOB_COLOUR = '#7ae582';
const PIXELS_PER_METRE = 1;
const MINIMAP_RADIUS_METRES = 160;

/** Draw the static island once; maps then copy from this image instead of redrawing roads every frame. */
function renderIsland(layout: WorldLayout, projection: MapProjection, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const s = projection.scale;
  const rect = (minX: number, maxX: number, minZ: number, maxZ: number): [number, number, number, number] => {
    const a = projection.toMap(maxX, maxZ);
    return [a.x, a.y, (maxX - minX) * s, (maxZ - minZ) * s];
  };

  ctx.fillStyle = SEA;
  ctx.fillRect(0, 0, width, height);
  layout.districts.forEach(({ district, area }) => {
    ctx.fillStyle = LAND[district];
    ctx.fillRect(...rect(area.minX, area.maxX, area.minZ, area.maxZ));
  });
  ctx.fillStyle = WATER;
  layout.water.forEach((w) => ctx.fillRect(...rect(w.minX, w.maxX, w.minZ, w.maxZ)));

  ctx.fillStyle = BLOCK;
  layout.obstacles
    .filter((o) => o.kind === 'building' || o.kind === 'shed')
    .forEach((o) => ctx.fillRect(...rect(o.centre.x - o.halfExtents.x, o.centre.x + o.halfExtents.x, o.centre.z - o.halfExtents.z, o.centre.z + o.halfExtents.z)));

  // Districts closed tonight: hatched over, so it is plain where she cannot go yet.
  const closed = new Set(layout.closedDistricts ?? []);
  layout.districts
    .filter(({ district }) => closed.has(district))
    .forEach(({ area }) => {
      const [x, y, w, h] = rect(area.minX, area.maxX, area.minZ, area.maxZ);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = 'rgb(8 14 20 / 55%)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgb(255 204 0 / 35%)';
      ctx.lineWidth = 3;
      for (let d = -h; d < w; d += 14) {
        ctx.beginPath();
        ctx.moveTo(x + d, y + h);
        ctx.lineTo(x + d + h, y);
        ctx.stroke();
      }
      ctx.restore();
    });

  ctx.lineCap = 'square';
  layout.roads.forEach((road) => {
    const a = projection.toMap(road.from.x, road.from.z);
    const b = projection.toMap(road.to.x, road.to.z);
    ctx.strokeStyle = ROAD[road.surface] ?? ROAD.asphalt!;
    ctx.lineWidth = Math.max(1.5, road.width * s);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  });
  return canvas;
}

function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, heading: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(arrowAngle(heading));
  ctx.fillStyle = PLAYER;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.7, size);
  ctx.lineTo(0, size * 0.5);
  ctx.lineTo(-size * 0.7, size);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawService(ctx: CanvasRenderingContext2D, kind: Service['kind'], x: number, y: number, size: number): void {
  ctx.fillStyle = SERVICE_COLOUR[kind];
  ctx.strokeStyle = 'rgb(10 20 28 / 90%)';
  ctx.lineWidth = Math.max(1.5, size / 3);
  ctx.beginPath();
  if (kind === 'respray') ctx.rect(x - size, y - size, size * 2, size * 2);
  else ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawJobOffer(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = JOB_COLOUR;
  ctx.strokeStyle = 'rgb(10 20 28 / 90%)';
  ctx.lineWidth = Math.max(1.5, size / 3);
  ctx.beginPath();
  ctx.moveTo(x, y - size * 1.3);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + size * 1.3);
  ctx.lineTo(x - size, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawObjective(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.strokeStyle = 'rgb(10 20 28 / 90%)';
  ctx.lineWidth = size * 0.9;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = JOB_COLOUR;
  ctx.lineWidth = size * 0.5;
  ctx.stroke();
}

/** A small arrow on the minimap's rim pointing at an objective beyond its edge. */
function drawEdgePointer(ctx: CanvasRenderingContext2D, cx: number, cy: number, dx: number, dy: number, radius: number): void {
  const angle = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  ctx.rotate(angle);
  ctx.fillStyle = JOB_COLOUR;
  ctx.strokeStyle = 'rgb(10 20 28 / 90%)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-5, -6);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export interface IslandMaps {
  update(snapshot: Snapshot): void;
  toggleFullMap(): void;
  readonly isFullMapOpen: boolean;
}

/** The corner minimap (follows the player, north up) and the full-island map overlay. */
export function createIslandMaps(layout: WorldLayout, minimap: HTMLCanvasElement, fullMap: HTMLCanvasElement): IslandMaps {
  const width = Math.ceil(layout.bounds.halfX * 2 * PIXELS_PER_METRE);
  const height = Math.ceil(layout.bounds.halfZ * 2 * PIXELS_PER_METRE);
  const projection = mapProjection(layout.bounds, width, height);
  const island = renderIsland(layout, projection, width, height);
  const mini = minimap.getContext('2d');
  const full = fullMap.getContext('2d');
  let open = false;

  const drawMinimap = (snapshot: Snapshot): void => {
    if (!mini) return;
    const { width: w, height: h } = minimap;
    const centre = projection.toMap(snapshot.protagonist.position.x, snapshot.protagonist.position.z);
    const radius = MINIMAP_RADIUS_METRES * projection.scale;
    mini.fillStyle = SEA;
    mini.fillRect(0, 0, w, h);
    mini.drawImage(island, centre.x - radius, centre.y - radius, radius * 2, radius * 2, 0, 0, w, h);
    const zoom = w / (radius * 2);
    layout.services.forEach((s) => {
      const at = projection.toMap(s.position.x, s.position.z);
      const x = (at.x - centre.x) * zoom + w / 2;
      const y = (at.y - centre.y) * zoom + h / 2;
      if (x > -6 && x < w + 6 && y > -6 && y < h + 6) drawService(mini, s.kind, x, y, 5);
    });
    const toMini = (p: { x: number; z: number }) => {
      const at = projection.toMap(p.x, p.z);
      return { x: (at.x - centre.x) * zoom + w / 2, y: (at.y - centre.y) * zoom + h / 2 };
    };
    snapshot.jobOffers.forEach((o) => {
      const at = toMini(o.marker);
      if (at.x > -8 && at.x < w + 8 && at.y > -8 && at.y < h + 8) drawJobOffer(mini, at.x, at.y, 5);
    });
    const goal = snapshot.job?.objective.at;
    if (goal) {
      const at = toMini(goal);
      const dx = at.x - w / 2;
      const dy = at.y - h / 2;
      const rim = w / 2 - 10;
      if (Math.sqrt(dx * dx + dy * dy) < rim) drawObjective(mini, at.x, at.y, 6);
      else drawEdgePointer(mini, w / 2, h / 2, dx, dy, rim);
    }
    drawArrow(mini, w / 2, h / 2, snapshot.protagonist.heading, 8);
  };

  const drawFullMap = (snapshot: Snapshot): void => {
    if (!full) return;
    const rectBox = fullMap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio, 2);
    const w = Math.round(rectBox.width * dpr);
    const h = Math.round(rectBox.height * dpr);
    if (fullMap.width !== w || fullMap.height !== h) {
      fullMap.width = w;
      fullMap.height = h;
    }
    const fit = mapProjection(layout.bounds, w, h);
    const origin = fit.toMap(layout.bounds.halfX, layout.bounds.halfZ);
    full.clearRect(0, 0, w, h);
    full.drawImage(island, origin.x, origin.y, layout.bounds.halfX * 2 * fit.scale, layout.bounds.halfZ * 2 * fit.scale);

    full.font = `600 ${Math.round(14 * dpr)}px Trebuchet MS, system-ui, sans-serif`;
    full.textAlign = 'center';
    full.fillStyle = '#fff4ec';
    full.strokeStyle = 'rgb(10 20 28 / 85%)';
    full.lineWidth = 4 * dpr;
    full.lineJoin = 'round';
    layout.districts.forEach(({ district, area }) => {
      // Offset from the centre: the Strip boulevard runs through the middle of several Districts.
      const at = fit.toMap((area.minX + area.maxX) / 2, area.minZ + (area.maxZ - area.minZ) * 0.62);
      const label = `${districtLabel(district).toUpperCase()}${(layout.closedDistricts ?? []).includes(district) ? ' · CLOSED TONIGHT' : ''}`;
      full.strokeText(label, at.x, at.y);
      full.fillText(label, at.x, at.y);
    });
    layout.services.forEach((s) => {
      const at = fit.toMap(s.position.x, s.position.z);
      drawService(full, s.kind, at.x, at.y, 6 * dpr);
    });
    snapshot.jobOffers.forEach((o) => {
      const at = fit.toMap(o.marker.x, o.marker.z);
      drawJobOffer(full, at.x, at.y, 7 * dpr);
    });
    const goal = snapshot.job?.objective.at;
    if (goal) {
      const at = fit.toMap(goal.x, goal.z);
      drawObjective(full, at.x, at.y, 9 * dpr);
    }
    // Legend, bottom left.
    full.textAlign = 'left';
    full.font = `600 ${Math.round(13 * dpr)}px Trebuchet MS, system-ui, sans-serif`;
    (
      [
        ['respray', 'Respray shop'],
        ['wardrobe', 'Wardrobe stash'],
        ['job', 'Job'],
        ['objective', 'Objective'],
      ] as const
    ).forEach(([kind, label], i) => {
      const x = 24 * dpr;
      const y = h - (24 + i * 24) * dpr;
      if (kind === 'job') drawJobOffer(full, x, y, 6 * dpr);
      else if (kind === 'objective') drawObjective(full, x, y, 6 * dpr);
      else drawService(full, kind, x, y, 6 * dpr);
      full.fillStyle = '#fff4ec';
      full.strokeStyle = 'rgb(10 20 28 / 85%)';
      full.lineWidth = 4 * dpr;
      full.strokeText(label, x + 14 * dpr, y + 4 * dpr);
      full.fillText(label, x + 14 * dpr, y + 4 * dpr);
    });
    const player = fit.toMap(snapshot.protagonist.position.x, snapshot.protagonist.position.z);
    drawArrow(full, player.x, player.y, snapshot.protagonist.heading, 10 * dpr);
  };

  return {
    update(snapshot) {
      drawMinimap(snapshot);
      if (open) drawFullMap(snapshot);
    },
    toggleFullMap() {
      open = !open;
      fullMap.hidden = !open;
    },
    get isFullMapOpen() {
      return open;
    },
  };
}
