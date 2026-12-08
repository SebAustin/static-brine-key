/**
 * Where things are on Brine Key: the facts an agent or a tester needs to stand somewhere on
 * purpose. Prints the island's size, each District's area and a ready-made `?spawn=` for it, the
 * water, the main roads, the services, the Landmarks and how many street lamps there are.
 *
 *   pnpm layout            # the whole island
 *   pnpm layout --night 1  # as it stands on that Night (closed Districts listed)
 *
 * Coordinates are metres: x runs west (negative) to east, z north (negative) to south. A heading of
 * 0 faces +z (south); 90 faces +x (east); 180 north; 270 west.
 */
import { landmarkSites } from '../src/render/landmarks';
import { lampSites } from '../src/render/street-lights';
import { brineKey, unlocksFor } from '../src/sim';

const args = process.argv.slice(2);
const night = args.includes('--night') ? Number(args[args.indexOf('--night') + 1]) : null;
const layout = brineKey();
const r = (n: number): number => Math.round(n * 10) / 10;

console.log(`Brine Key: ${layout.bounds.halfX * 2} m west to east, ${layout.bounds.halfZ * 2} m north to south (x ±${layout.bounds.halfX}, z ±${layout.bounds.halfZ}).`);
if (night !== null) console.log(`Night ${night} opens: ${JSON.stringify(unlocksFor(night))}`);

/** One spawn on a street in each District: the same four the performance report uses, known to be clear. */
const SPAWNS: Readonly<Record<string, string>> = { marina: '-471.75,-50,0', 'motel-strip': '-200,4.5,90', causeway: '400,-92,90', backroads: '418,100,0' };

console.log('\nDistricts (area, then a spawn on a street there):');
layout.districts.forEach(({ district, area }) => {
  console.log(`  ${district.padEnd(12)} x ${area.minX}..${area.maxX}, z ${area.minZ}..${area.maxZ}   ?spawn=${SPAWNS[district] ?? '(none listed)'}`);
});

console.log('\nWater:');
layout.water.forEach((w) => console.log(`  x ${w.minX}..${w.maxX}, z ${w.minZ}..${w.maxZ}`));

console.log('\nMain roads (10 m wide or more):');
layout.roads.filter((road) => road.width >= 10).forEach((road) => console.log(`  ${road.surface.padEnd(8)} ${r(road.from.x)},${r(road.from.z)} to ${r(road.to.x)},${r(road.to.z)}   ${road.width} m wide`));
console.log(`  (and ${layout.roads.filter((road) => road.width < 10).length} narrower roads)`);

console.log('\nServices:');
layout.services.forEach((s) => console.log(`  ${s.kind.padEnd(9)} ${r(s.position.x)},${r(s.position.z)}`));

console.log('\nLandmarks:');
landmarkSites(layout).forEach((s) => console.log(`  ${s.kind.padEnd(13)} ${s.district.padEnd(12)} ${r(s.x)},${r(s.z)}`));

console.log(`\nStreet lamps: ${lampSites(layout).length}. Buildings: ${layout.obstacles.filter((o) => o.kind === 'building').length}. Trees: ${layout.obstacles.filter((o) => o.kind === 'tree').length}.`);
console.log('\nTest switches: ?seed= ?spawn=x,z,heading ?grade=0..1 ?weather=clear|haze|squall ?heat=0..100 (needs ?seed= or ?spawn=) ?ai=off ?music=off ?broadcasts=off ?ambience=off');
