import { describe, expect, it } from "vitest";
import { DEFAULT_MENUS, generateProblem, MAX_MENUS, MIN_MENUS, LEVELS, MAP_HEIGHT, MAP_WIDTH, type Level } from "../src/problem";

describe("generateProblem", () => {
  it("同じ難易度とシードなら同じ問題になる", () => {
    expect(generateProblem("normal", 42)).toEqual(generateProblem("normal", 42));
    expect(generateProblem("normal", 42)).not.toEqual(generateProblem("normal", 43));
  });

  it("メニュー数を変えても地図は変わらない", () => {
    const positions = (menuCount: number) => {
      const problem = generateProblem("normal", 42, menuCount);
      expect(problem.menus).toHaveLength(menuCount);
      expect(Math.max(...problem.customers.map((c) => c.menu))).toBeLessThan(menuCount);
      return [...problem.customers, ...problem.sites].map(({ x, y }) => [x, y]);
    };
    for (let count = MIN_MENUS; count <= MAX_MENUS; count++) {
      expect(positions(count)).toEqual(positions(DEFAULT_MENUS));
    }
  });

  it.each(Object.keys(LEVELS) as Level[])("%s は仕様どおりの規模になる", (level) => {
    for (let seed = 0; seed < 100; seed++) {
      const problem = generateProblem(level, seed);
      expect(problem.customers).toHaveLength(LEVELS[level].customers);
      expect(problem.sites).toHaveLength(LEVELS[level].sites);
      expect(problem.menus).toHaveLength(DEFAULT_MENUS);
      for (const p of [...problem.customers, ...problem.sites]) {
        expect(p.x >= 0 && p.x <= MAP_WIDTH && p.y >= 0 && p.y <= MAP_HEIGHT).toBe(true);
      }
      for (const c of problem.customers) {
        const gaps = problem.sites.map((s) => Math.hypot(s.x - c.x, s.y - c.y));
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(48);
      }
    }
  });
});
