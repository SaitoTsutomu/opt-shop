import type { Customer, Plan, Problem } from "./problem";

export type Outcome =
  | { kind: "ordered"; site: number }
  /** 圏内に店舗はあるが、欲しいメニューを揃えた店舗がない */
  | { kind: "noMenu" }
  /** 圏内に店舗がない */
  | { kind: "outOfRange" };

export interface Evaluation {
  /** 売上高（円） */
  sales: number;
  /** 顧客ごとの結果 */
  outcomes: Outcome[];
}

/** 圏内の候補地を近い順に返す。距離が同じなら番号の小さい順 */
export function sitesInRange(problem: Problem, customer: Customer): number[] {
  return problem.sites
    .map((s, index) => ({ index, d2: (s.x - customer.x) ** 2 + (s.y - customer.y) ** 2 }))
    .filter(({ d2 }) => d2 <= problem.radius ** 2)
    .sort((a, b) => a.d2 - b.d2 || a.index - b.index)
    .map(({ index }) => index);
}

/** 費用の合計（万円） */
export function planCost(problem: Problem, plan: Plan): number {
  let cost = 0;
  plan.forEach((menus, j) => {
    if (!menus) return;
    cost += problem.sites[j].cost;
    for (const m of menus) cost += problem.menus[m].cost;
  });
  return cost;
}

export function evaluate(problem: Problem, plan: Plan): Evaluation {
  let sales = 0;
  const outcomes = problem.customers.map((customer): Outcome => {
    const stores = sitesInRange(problem, customer).filter((j) => plan[j]);
    if (stores.length === 0) return { kind: "outOfRange" };
    const site = stores.find((j) => plan[j]!.includes(customer.menu));
    if (site === undefined) return { kind: "noMenu" };
    sales += problem.menus[customer.menu].price;
    return { kind: "ordered", site };
  });
  return { sales, outcomes };
}
