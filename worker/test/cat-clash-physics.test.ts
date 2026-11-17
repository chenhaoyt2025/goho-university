import { describe, expect, it } from "vitest";
import {
  accelerationForRunDistance,
  recordCatFall,
  resolveCatCollision,
  type CollisionBody
} from "../src/cat-clash-room";

const body = (id: string, x: number, vx: number, invulnerableUntil = 0): CollisionBody => ({
  id, x, z: 0, y: 0, vx, vz: 0, vy: 0, grounded: true,
  runDistance: 30, hitBy: null, lastHitAt: 0, invulnerableUntil
});

describe("Cat Clash authoritative physics", () => {
  it("ramps acceleration from the baseline to its configured cap", () => {
    expect(accelerationForRunDistance(0)).toBe(5);
    expect(accelerationForRunDistance(13)).toBe(10);
    expect(accelerationForRunDistance(26)).toBe(15);
    expect(accelerationForRunDistance(200)).toBe(15);
  });

  it("resolves a fast equal-mass collision with counter impulse and lift", () => {
    const a = body("a", -0.5, 3);
    const b = body("b", 0.5, -3);
    const impact = resolveCatCollision(a, b, 10_000);
    expect(impact).toBe(6);
    expect(a.vx).toBeLessThan(0);
    expect(b.vx).toBeGreaterThan(0);
    expect(a.vy).toBeGreaterThan(0);
    expect(b.vy).toBeGreaterThan(a.vy);
    expect(a.hitBy).toBe("b");
    expect(b.hitBy).toBe("a");
    expect(a.runDistance).toBeLessThan(30);
  });

  it("separates a gentle contact without awarding a hit", () => {
    const a = body("a", -0.5, 0.5);
    const b = body("b", 0.5, -0.5);
    expect(resolveCatCollision(a, b, 10_000)).toBe(1);
    expect(a.hitBy).toBeNull();
    expect(b.hitBy).toBeNull();
  });

  it("does not collide with a cat protected by its respawn shield", () => {
    const a = body("a", -0.5, 3, 11_000);
    const b = body("b", 0.5, -3);
    expect(resolveCatCollision(a, b, 10_000)).toBe(0);
    expect(a.vx).toBe(3);
    expect(b.vx).toBe(-3);
  });

  it("awards a fall knockout only to a recent valid hitter", () => {
    const victim = { id: "victim", falls: 0, hitBy: "attacker", lastHitAt: 9_000 };
    const attacker = { id: "attacker", knockouts: 0 };
    expect(recordCatFall(victim, [attacker], 10_000)).toBe("attacker");
    expect(victim.falls).toBe(1);
    expect(attacker.knockouts).toBe(1);
    victim.lastHitAt = 1_000;
    expect(recordCatFall(victim, [attacker], 10_000)).toBeNull();
    expect(victim.falls).toBe(2);
    expect(attacker.knockouts).toBe(1);
  });
});
