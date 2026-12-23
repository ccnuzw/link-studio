import { describe, expect, it } from "vitest";
import { alignmentGuides, findAxisSnap } from "../../src/renderer/workspace/alignment";

describe("canvas alignment", () => {
  const target = { id: "target", rect: { x: 100, y: 80, width: 200, height: 120 } };

  it("snaps matching anchors and keeps a lock within release distance", () => {
    const moving = { x: 296, y: 300, width: 120, height: 80 };
    const first = findAxisSnap(moving, [target], "x", 5, 10);
    expect(first?.delta).toBe(4);
    expect(first?.lock.targetId).toBe("target");

    const locked = findAxisSnap({ ...moving, x: 304 }, [target], "x", 1, 10, first?.lock);
    expect(locked?.delta).toBe(-4);
    expect(locked?.lock).toEqual(first?.lock);
  });

  it("prefers an aligned nearby node over a slightly closer distant node", () => {
    const moving = { x: 0, y: 0, width: 100, height: 100 };
    const nearby = { id: "nearby", rect: { x: 103, y: 0, width: 100, height: 100 } };
    const distant = { id: "distant", rect: { x: 101, y: 500, width: 100, height: 100 } };

    expect(findAxisSnap(moving, [distant, nearby], "x", 5, 10)?.lock.targetId).toBe("nearby");
  });

  it("releases a stale alignment lock when another nearby target is clearly better", () => {
    const lockedTarget = { id: "locked", rect: { x: 100, y: 0, width: 100, height: 100 } };
    const betterTarget = { id: "better", rect: { x: 146, y: 0, width: 100, height: 100 } };
    const lock = findAxisSnap(
      { x: 96, y: 0, width: 100, height: 100 },
      [lockedTarget],
      "x",
      5,
      10,
    )?.lock;

    expect(
      findAxisSnap(
        { x: 96, y: 0, width: 100, height: 100 },
        [lockedTarget, betterTarget],
        "x",
        5,
        10,
        lock,
      )?.lock.targetId,
    ).toBe("better");
  });

  it("creates a guide only across the visible gap or overlap", () => {
    expect(alignmentGuides({ x: 300, y: 90, width: 100, height: 80 }, target.rect, "x")).toEqual([
      { axis: "x", value: 300, from: 90, to: 170 },
    ]);
    expect(alignmentGuides({ x: 301, y: 300, width: 100, height: 80 }, target.rect, "x")).toEqual(
      [],
    );
  });
});
