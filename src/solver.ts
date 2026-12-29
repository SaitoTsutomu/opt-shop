import type { Highs } from "highs";
import { sitesInRange } from "./evaluate";
import type { Plan, Problem } from "./problem";

export interface SolveResult {
  plan: Plan;
  /** 最適性が証明されたか。falseなら時間切れの暫定解 */
  optimal: boolean;
  /** ソルバーが報告した目的関数値（円） */
  objective: number;
}

const TIME_LIMIT_SECONDS = 60;

/** 定式化をCPLEX LP形式で書き出す。記号は docs/spec.md に対応する */
export function buildModel(problem: Problem): string {
  const { menus, customers, sites, budget } = problem;
  const objective: string[] = [];
  const cost: string[] = [];
  const constraints: string[] = [];
  const bounds: string[] = [];
  const binaries: string[] = [];

  sites.forEach((site, j) => {
    binaries.push(`y_${j}`);
    cost.push(`${site.cost} y_${j}`);
    menus.forEach((menu, m) => {
      binaries.push(`z_${j}_${m}`);
      cost.push(`${menu.cost} z_${j}_${m}`);
      constraints.push(`z_${j}_${m} - y_${j} <= 0`);
    });
  });

  customers.forEach((customer, i) => {
    const near = sitesInRange(problem, customer);
    if (near.length === 0) return;
    objective.push(`${menus[customer.menu].price} u_${i}`);
    const stocked = near.map((j) => `z_${j}_${customer.menu}`);
    constraints.push(`u_${i} - ${stocked.join(" - ")} <= 0`);
    bounds.push(`u_${i} <= 1`);
  });

  // 圏内の顧客が1人もいなくても目的関数が空にならないようにする
  if (objective.length === 0) objective.push("0 y_0");

  return [
    "Maximize",
    objective.join("\n + "),
    "Subject To",
    `${cost.join("\n + ")} <= ${budget}`,
    ...constraints,
    // 下限は既定で0
    "Bounds",
    ...bounds,
    "Binary",
    ...binaries,
    "End",
  ].join("\n");
}

export function solve(highs: Highs, problem: Problem): SolveResult {
  const solution = highs.solve(buildModel(problem), {
    time_limit: TIME_LIMIT_SECONDS,
    mip_rel_gap: 0,
  });
  if (solution.Status !== "Optimal" && solution.Status !== "Time limit reached") {
    throw new Error(`最適化に失敗しました（${solution.Status}）`);
  }
  const isOn = (name: string) => {
    const column = solution.Columns[name];
    return column !== undefined && "Primal" in column && column.Primal > 0.5;
  };
  return {
    plan: problem.sites.map((_, j) =>
      isOn(`y_${j}`) ? problem.menus.map((_, m) => m).filter((m) => isOn(`z_${j}_${m}`)) : null,
    ),
    optimal: solution.Status === "Optimal",
    objective: solution.ObjectiveValue,
  };
}
