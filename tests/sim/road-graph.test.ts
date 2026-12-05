import { describe, expect, it } from 'vitest';
import { brineKey, type Road } from '../../src/sim';
import { buildRoadGraph, lanePoint, pavementPoint } from '../../src/sim/road-graph';

const road = (fx: number, fz: number, tx: number, tz: number, width = 12): Road => ({
  from: { x: fx, z: fz },
  to: { x: tx, z: tz },
  width,
  surface: 'asphalt',
});

describe('road graph', () => {
  it('splits crossing roads at a four-way junction', () => {
    const graph = buildRoadGraph([road(0, -100, 0, 100), road(-100, 0, 100, 0)]);
    const junctions = graph.nodes.filter((n) => n.junction);
    expect(junctions).toHaveLength(1);
    expect(junctions[0]).toMatchObject({ x: 0, z: 0 });
    // 4 undirected pieces, each driveable both ways.
    expect(graph.edges).toHaveLength(8);
    expect(graph.outgoing.get(junctions[0]!.id)).toHaveLength(4);
  });

  it('joins a road that ends on another as a T-junction', () => {
    const graph = buildRoadGraph([road(-100, 0, 100, 0), road(0, 0, 0, 80)]);
    const t = graph.nodes.find((n) => n.x === 0 && n.z === 0);
    expect(t?.junction).toBe(true);
    expect(graph.outgoing.get(t!.id)).toHaveLength(3);
  });

  it('keeps traffic on the right: lanes sit right of the direction of travel', () => {
    const graph = buildRoadGraph([road(0, -100, 0, 100)]);
    const north = graph.edges.find((e) => e.dir.z > 0)!;
    const south = graph.edges.find((e) => e.dir.z < 0)!;
    // Facing +z the driver's right is -x (y up, right-handed).
    expect(lanePoint(north, 50).x).toBeCloseTo(-3);
    expect(lanePoint(south, 50).x).toBeCloseTo(3);
    expect(pavementPoint(north, 50).x).toBeCloseTo(-7.6);
  });

  it('links every junction on Brine Key into one network', () => {
    const graph = buildRoadGraph(brineKey().roads);
    const reached = new Set<number>();
    const queue = [graph.nodes[0]!.id];
    while (queue.length > 0) {
      const id = queue.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      (graph.outgoing.get(id) ?? []).forEach((edgeId) => queue.push(graph.edges[edgeId]!.to));
    }
    expect(reached.size).toBe(graph.nodes.length);
    expect(graph.nodes.filter((n) => n.junction).length).toBeGreaterThan(60);
  });
});
