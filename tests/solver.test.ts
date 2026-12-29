import highsLoader from "highs";
import { describe, expect, it } from "vitest";
import { evaluate, planCost } from "../src/evaluate";
import { generateProblem, MAX_MENUS, type Plan, type Problem } from "../src/problem";
import { solve } from "../src/solver";

const highs = await highsLoader();

/** 全列挙による最大の売上高 */
function bruteForce(problem: Problem): number {
  const subsets = Array.from({ length: 1 << problem.menus.length }, (_, bits) =>
    problem.menus.map((_, m) => m).filter((m) => bits & (1 << m)),
  );
  let best = 0;
  const search = (plan: Plan) => {
    if (planCost(problem, plan) > problem.budget) return;
    if (plan.length === problem.sites.length) {
      best = Math.max(best, evaluate(problem, plan).sales);
      return;
    }
    for (const choice of [null, ...subsets]) search([...plan, choice]);
  };
  search([]);
  return best;
}

describe("solve", () => {
  it.each(Array.from({ length: 20 }, (_, seed) => seed))(
    "小さい問題で全列挙と一致する（シード %i）",
    (seed) => {
      const base = generateProblem("easy", seed);
      const problem = { ...base, sites: base.sites.slice(0, 5), radius: 350 };
      const result = solve(highs, problem);
      const { sales } = evaluate(problem, result.plan);
      expect(result.optimal).toBe(true);
      expect(planCost(problem, result.plan)).toBeLessThanOrEqual(problem.budget);
      expect(sales).toBe(bruteForce(problem));
      expect(result.objective).toBeCloseTo(sales, 3);
    },
    30000,
  );

  it("難しい問題も最適に解け、目的関数値が売上高と一致する", () => {
    for (let seed = 0; seed < 10; seed++) {
      const problem = generateProblem("hard", seed, MAX_MENUS);
      const result = solve(highs, problem);
      expect(result.optimal).toBe(true);
      expect(planCost(problem, result.plan)).toBeLessThanOrEqual(problem.budget);
      expect(result.objective).toBeCloseTo(evaluate(problem, result.plan).sales, 3);
    }
  }, 120000);

  it("圏内に顧客がいなくても解ける", () => {
    const problem = { ...generateProblem("easy", 0), radius: 0 };
    expect(evaluate(problem, solve(highs, problem).plan).sales).toBe(0);
  });
});
