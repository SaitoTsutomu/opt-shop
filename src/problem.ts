export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 700;
export const MAX_SEED = 999999;

export interface Menu {
  name: string;
  /** 価格（円） */
  price: number;
  /** 1店舗で揃える費用（万円） */
  cost: number;
}

export interface Customer {
  x: number;
  y: number;
  /** 欲しいメニューの番号 */
  menu: number;
}

export interface Site {
  x: number;
  y: number;
  /** 出店費（万円） */
  cost: number;
}

export interface Problem {
  menus: Menu[];
  customers: Customer[];
  sites: Site[];
  /** 顧客が出かける距離の上限 */
  radius: number;
  /** 予算（万円） */
  budget: number;
}

/** 候補地ごとに、出店しないならnull、出店するなら揃えるメニューの番号 */
export type Plan = (number[] | null)[];

export type Level = "easy" | "normal" | "hard";

interface LevelSpec {
  label: string;
  customers: number;
  sites: number;
  radius: number;
  /** 予算の目安となる店舗数 */
  stores: number;
}

export const LEVELS: Record<Level, LevelSpec> = {
  easy: { label: "易", customers: 20, sites: 6, radius: 220, stores: 2 },
  normal: { label: "中", customers: 40, sites: 10, radius: 190, stores: 3 },
  hard: { label: "難", customers: 60, sites: 15, radius: 170, stores: 5 },
};

const MENU_NAMES = ["ラーメン", "カレー", "寿司", "パスタ", "うどん"];
export const MIN_MENUS = 2;
export const MAX_MENUS = MENU_NAMES.length;
export const DEFAULT_MENUS = 3;

/** シードから0以上1未満の乱数列を作る（mulberry32） */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Point {
  x: number;
  y: number;
}

/** 候補地と顧客の間隔。番号や費用の表示に顧客の点が隠れないようにする */
const SITE_CLEARANCE = 48;

export function generateProblem(level: Level, seed: number, menuCount = DEFAULT_MENUS): Problem {
  const spec = LEVELS[level];
  const random = createRandom(seed);
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

  // 全メニュー分の乱数を使ってから絞り、メニュー数を変えても地図が変わらないようにする
  const menus: Menu[] = MENU_NAMES.map((name) => ({
    name,
    price: int(8, 15) * 100,
    cost: int(2, 6) * 10,
  })).slice(0, menuCount);

  /** othersからminGap以上、avoidからSITE_CLEARANCE以上離れた点を選ぶ。見つからなければminGapを狭める */
  const place = (
    sample: () => Point,
    margin: number,
    minGap: number,
    others: Point[],
    avoid: Point[] = [],
  ): Point => {
    const apart = (p: Point, points: Point[], gap: number) =>
      points.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= gap);
    for (let gap = minGap; ; gap *= 0.8) {
      for (let trial = 0; trial < 30; trial++) {
        const point = sample();
        const { x, y } = point;
        const inside =
          x >= margin && x <= MAP_WIDTH - margin && y >= margin && y <= MAP_HEIGHT - margin;
        if (inside && apart(point, others, gap) && apart(point, avoid, SITE_CLEARANCE)) {
          return point;
        }
      }
    }
  };
  const anywhere = () => ({ x: int(0, MAP_WIDTH), y: int(0, MAP_HEIGHT) });

  const sites: Site[] = [];
  while (sites.length < spec.sites) {
    sites.push({ ...place(anywhere, 70, 130, sites), cost: int(8, 20) * 10 });
  }

  // 顧客の7割は街（クラスター）の周辺に、残りは地図全体に散らばる
  const towns = Array.from({ length: 4 }, () => ({
    x: int(150, MAP_WIDTH - 150),
    y: int(150, MAP_HEIGHT - 150),
  }));
  const nearTown = () => {
    const town = towns[int(0, towns.length - 1)];
    const offset = () => Math.round((random() + random() + random() - 1.5) * 200);
    return { x: town.x + offset(), y: town.y + offset() };
  };
  const customers: Customer[] = [];
  while (customers.length < spec.customers) {
    const sample = random() < 0.7 ? nearTown : anywhere;
    customers.push({
      ...place(sample, 20, 28, customers, sites),
      menu: int(0, menuCount - 1),
    });
  }

  const storeCost = mean(sites.map((s) => s.cost)) + 2 * mean(menus.map((m) => m.cost));
  const budget = Math.round((spec.stores * storeCost) / 10) * 10;

  return { menus, customers, sites, radius: spec.radius, budget };
}
