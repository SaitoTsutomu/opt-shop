import { describe, expect, it } from "vitest";
import { evaluate, planCost } from "../src/evaluate";
import type { Problem } from "../src/problem";

const problem: Problem = {
  menus: [
    { name: "A", price: 1000, cost: 20 },
    { name: "B", price: 700, cost: 30 },
  ],
  sites: [
    { x: 0, y: 0, cost: 100 },
    { x: 100, y: 0, cost: 150 },
  ],
  customers: [
    { x: 40, y: 0, menu: 0 },
    { x: 50, y: 0, menu: 1 },
    { x: 200, y: 0, menu: 0 },
    { x: 201, y: 0, menu: 0 },
  ],
  radius: 100,
  budget: 1000,
};

describe("evaluate", () => {
  it("最寄り店にメニューがなければ、メニューがある次に近い店に注文する", () => {
    expect(evaluate(problem, [[0], [0]]).outcomes[0]).toEqual({ kind: "ordered", site: 0 });
    expect(evaluate(problem, [[1], [0]]).outcomes[0]).toEqual({ kind: "ordered", site: 1 });
  });

  it("圏内のどの店にもメニューがなければ注文しない", () => {
    expect(evaluate(problem, [[1], []]).outcomes[0]).toEqual({ kind: "noMenu" });
  });

  it("距離が同じなら番号の小さい店舗を選ぶ", () => {
    expect(evaluate(problem, [[1], [1]]).outcomes[1]).toEqual({ kind: "ordered", site: 0 });
  });

  it("距離の上限ちょうどは圏内、超えると圏外", () => {
    const { outcomes } = evaluate(problem, [null, [0]]);
    expect(outcomes[2]).toEqual({ kind: "ordered", site: 1 });
    expect(outcomes[3]).toEqual({ kind: "outOfRange" });
  });

  it("売上高と費用を合計する", () => {
    expect(evaluate(problem, [[0, 1], [0]]).sales).toBe(1000 + 700 + 1000);
    expect(planCost(problem, [[0, 1], [0]])).toBe(100 + 20 + 30 + 150 + 20);
  });
});
