import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { type Box, createCamera, nameSpace, shotFor } from "./camera";
import { buildParticles, KIND, PHONE, RINGS, SLOTS, WEB, Y } from "./geometry";
import { findPart } from "./hit";

/** Stage sizes with the box engine.ts leaves next to the panel. */
const BOXES: Record<string, Box> = {
  laptop: { W: 1440, H: 900, x: 554, y: 56, w: 870, h: 812 },
  desktop: { W: 1920, H: 1080, x: 794, y: 56, w: 1110, h: 992 },
  tablet: { W: 1024, H: 768, x: 434, y: 56, w: 574, h: 680 },
  phone: { W: 390, H: 664, x: 64, y: 108, w: 326, h: 220 },
  "phone on its side": { W: 844, H: 340, x: 436, y: 56, w: 392, h: 252 },
  "small phone": { W: 360, H: 560, x: 64, y: 108, w: 296, h: 150 },
};
const at = (tab: number, box: Box, s = 1, yaw = 0) => {
  const cam = createCamera();
  cam.move(shotFor(tab, box, s), yaw, 1, Number.POSITIVE_INFINITY);
  cam.update(box.W, box.H);
  return cam;
};
const p = buildParticles(5000, mulberry32(1));
/** Where particle i stands in the finished system. */
const placed = (i: number): [number, number, number] => {
  const [x, y, z] = p.home.subarray(i * 3, i * 3 + 3);
  const [r, a] = p.polar.subarray(i * 2, i * 2 + 2);
  if (p.kind[i] === KIND.pod) {
    const slot = SLOTS[p.group[i]];
    return [slot.x + x, Y.pod + y, slot.z + z];
  }
  return r ? [Math.cos(a) * r, y, Math.sin(a) * r] : [x, y, z];
};

describe("camera", () => {
  it.each(Object.entries(BOXES))("every tab fits the room it has on a %s", (_, box) => {
    for (let tab = 0; tab < 5; tab++) {
      const cam = at(tab, box);
      // how far the drawing goes past each edge of its room, in px
      let past = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < p.n; i++) {
        if (p.kind[i] === KIND.dust || (tab && p.kind[i] !== tab - 1)) continue;
        const { x, y } = cam.project(...placed(i));
        past = Math.max(past, box.x - x, x - box.x - box.w, box.y - y, y - box.y - box.h);
      }
      expect(past, `tab ${tab}`).toBeLessThan(2);
    }
  });

  it("a ray through a projected point meets that point again", () => {
    const cam = at(3, BOXES.laptop, 1, 0.3);
    const q = cam.project(1.2, -0.7, 0.8);
    const back = cam.ray(q.x, q.y).point(q.w);
    expect(back.x).toBeCloseTo(1.2, 3);
    expect(back.y).toBeCloseTo(-0.7, 3);
    expect(back.z).toBeCloseTo(0.8, 3);
  });

  it("the name's points land on the letters they were read from", () => {
    const { W, H } = BOXES.laptop;
    const world = nameSpace(W, H);
    const q = at(0, BOXES.laptop, 0).project(world.x(300), world.y(420), 0);
    expect(q.x).toBeCloseTo(300, 2);
    expect(q.y).toBeCloseTo(420, 2);
  });
});

describe("findPart", () => {
  const running = (slot: number) => slot < 3;
  const find = (tab: number, x: number, y: number, z: number, box = BOXES.laptop) => {
    const cam = at(tab, box);
    const q = cam.project(x, y, z);
    return findPart(cam, q.x, q.y, running, false);
  };

  it("finds each kind of part where it is drawn", () => {
    expect(find(1, -1, Y.ui, 0)?.kind).toBe("ui");
    expect(find(1, PHONE.x, Y.ui, PHONE.z)?.kind).toBe("phone");
    expect(find(1, WEB.x, WEB.y, WEB.z)?.kind).toBe("ui");
    expect(find(3, SLOTS[1].x, Y.pod, SLOTS[1].z)).toMatchObject({ kind: "pod", i: 1 });
    expect(find(3, SLOTS[11].x, Y.pod - 0.46, SLOTS[11].z)).toMatchObject({ kind: "slot", i: 11 });
    for (const [i, r] of RINGS.entries())
      expect(find(2, 0, Y.api + r.y, r.r)).toMatchObject({ kind: "ring", i });
    const row = find(4, 1.5, Y.db, 1);
    expect(row?.kind).toBe("row");
    expect(row?.x).toBeCloseTo(1.5, 2);
    expect(row?.z).toBeCloseTo(1, 2);
  });

  it("finds nothing next to the system", () => {
    expect(find(0, 9, 0, 0)).toBeNull();
  });
});
