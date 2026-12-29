import "./style.css";
import { evaluate, planCost, type Evaluation } from "./evaluate";
import {
  DEFAULT_MENUS,
  generateProblem,
  LEVELS,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAX_MENUS,
  MAX_SEED,
  MIN_MENUS,
  type Level,
  type Plan,
  type Problem,
} from "./problem";
import type { SolveResult } from "./solver";
import type { WorkerResponse } from "./solver.worker";

const MENU_COLORS = ["#c23b22", "#946300", "#1c66a8", "#7a3f98", "#2b7548"];

type Optimization =
  | { status: "idle" }
  | { status: "running" }
  | { status: "done"; result: SolveResult }
  | { status: "failed"; message: string };

interface State {
  problem: Problem;
  plan: Plan;
  /** 地図と一覧で強調する店舗。最後に出店したか、指した店舗 */
  active: number | null;
  /** editing: 編集中、mine: 自分の結果を表示、best: 最適化の結果を表示 */
  view: "editing" | "mine" | "best";
  optimization: Optimization;
}

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const map = element("map");
const panel = element("panel");
const levelSelect = element<HTMLSelectElement>("level");
const menusSelect = element<HTMLSelectElement>("menus");
const seedInput = element<HTMLInputElement>("seed");

let state: State;
let worker: Worker | null = null;

const yen = (value: number) => `${value.toLocaleString("ja-JP")}円`;
const man = (value: number) => `${value.toLocaleString("ja-JP")}万円`;
const remaining = () => state.problem.budget - planCost(state.problem, state.plan);

// ---- 問題の読み込み ----

const randomSeed = () => Math.floor(Math.random() * (MAX_SEED + 1));

function loadProblem(level: Level, menuCount: number, seed: number) {
  worker?.terminate();
  worker = null;
  const problem = generateProblem(level, seed, menuCount);
  state = {
    problem,
    plan: problem.sites.map(() => null),
    active: null,
    view: "editing",
    optimization: { status: "idle" },
  };
  levelSelect.value = level;
  menusSelect.value = String(menuCount);
  seedInput.value = String(seed);
  history.replaceState(null, "", `?level=${level}&menus=${menuCount}&seed=${seed}`);
  render();
}

function loadFromUrl() {
  const params = new URLSearchParams(location.search);
  const level = params.get("level") ?? "";
  const menuCount = Number(params.get("menus"));
  const seed = params.get("seed") ?? "";
  loadProblem(
    Object.hasOwn(LEVELS, level) ? (level as Level) : "easy",
    Number.isInteger(menuCount) && menuCount >= MIN_MENUS && menuCount <= MAX_MENUS
      ? menuCount
      : DEFAULT_MENUS,
    /^\d{1,6}$/.test(seed) ? Number(seed) : randomSeed(),
  );
}

// ---- 操作 ----

function toggleSite(j: number) {
  if (state.view !== "editing") return;
  state.plan[j] = state.plan[j] ? null : [];
  state.active = state.plan[j] ? j : null;
  render();
}

function toggleMenu(j: number, m: number) {
  const menus = state.plan[j];
  if (!menus) return;
  state.plan[j] = menus.includes(m) ? menus.filter((other) => other !== m) : [...menus, m].sort();
  render();
}

/** 店舗jを地図と一覧で強調する。描き直さず、クラスだけを付け替える */
function highlight(j: number) {
  if (state.view !== "editing" || !state.plan[j]) return;
  state.active = j;
  applyHighlight();
}

function applyHighlight() {
  for (const target of document.querySelectorAll<HTMLElement | SVGElement>("[data-site]")) {
    const active = state.view === "editing" && Number(target.dataset.site) === state.active;
    target.classList.toggle("active", active);
  }
}

function setView(view: State["view"]) {
  state.view = view;
  render();
}

function optimize() {
  const current = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
  worker = current;
  const finish = (optimization: Optimization) => {
    current.terminate();
    if (worker !== current) return;
    worker = null;
    state.optimization = optimization;
    // 計算中に編集へ戻っていたら、画面は切り替えない
    if (optimization.status === "done" && state.view === "mine") state.view = "best";
    render();
  };
  current.onmessage = ({ data }: MessageEvent<WorkerResponse>) =>
    finish(
      data.ok
        ? { status: "done", result: data.result }
        : { status: "failed", message: data.message },
    );
  current.onerror = () =>
    finish({ status: "failed", message: "ソルバーを読み込めませんでした" });
  state.optimization = { status: "running" };
  render();
  current.postMessage(state.problem);
}

// ---- 表示 ----

function shownPlan(): Plan {
  return state.view === "best" && state.optimization.status === "done"
    ? state.optimization.result.plan
    : state.plan;
}

function chip(m: number): string {
  return `<span class="chip" style="background:${MENU_COLORS[m]}">${state.problem.menus[m].name[0]}</span>`;
}

function renderMap(plan: Plan, evaluation: Evaluation): string {
  const { sites, customers, menus, radius } = state.problem;
  const editable = state.view === "editing";

  const streets = [100, 300, 500, 700, 900]
    .map((x) => `<line class="street" x1="${x}" y1="0" x2="${x}" y2="${MAP_HEIGHT}"/>`)
    .concat(
      [110, 350, 590].map(
        (y) => `<line class="street" x1="0" y1="${y}" x2="${MAP_WIDTH}" y2="${y}"/>`,
      ),
    );

  const ranges = sites.map((s, j) =>
    plan[j] ? `<circle class="range" data-site="${j}" cx="${s.x}" cy="${s.y}" r="${radius}"/>` : "",
  );

  const links = customers.map((c, i) => {
    const outcome = evaluation.outcomes[i];
    if (editable || outcome.kind !== "ordered") return "";
    const s = sites[outcome.site];
    return `<line class="link" x1="${c.x}" y1="${c.y}" x2="${s.x}" y2="${s.y}"/>`;
  });

  const customerMarks = customers.map((c, i) => {
    const outcome = evaluation.outcomes[i];
    const cross =
      !editable && outcome.kind === "noMenu"
        ? `<path class="cross" d="M-11-11L11 11M11-11L-11 11"/>`
        : "";
    // 編集中は残りの需要を、結果では満たした需要を目立たせる
    const ordered = outcome.kind === "ordered";
    const tone = editable ? (ordered ? "faded" : "") : ordered ? "" : "unmet";
    return `<g class="customer ${tone}" transform="translate(${c.x} ${c.y})">
      <title>${menus[c.menu].name}が欲しい顧客${outcome.kind === "ordered" ? `（店舗${outcome.site + 1}に注文）` : ""}</title>
      <circle r="10" fill="${MENU_COLORS[c.menu]}"/><text>${menus[c.menu].name[0]}</text>${cross}
    </g>`;
  });

  const siteMarks = sites.map((s, j) => {
    const stocked = plan[j];
    const dots = (stocked ?? []).map(
      (m, k) =>
        `<circle cx="${(k - (stocked!.length - 1) / 2) * 13}" cy="-25" r="6" fill="${MENU_COLORS[m]}" stroke="#fff" stroke-width="1.5"/>`,
    );
    const label = `候補地${j + 1}、出店費${man(s.cost)}、${stocked ? "出店済み" : "未出店"}`;
    const classes = `site ${stocked ? "open" : ""} ${editable ? "editable" : ""}`;
    const interaction = editable ? `role="button" tabindex="0"` : `role="img"`;
    return `<g class="${classes}" id="site-${j}" data-site="${j}" ${interaction} aria-label="${label}" transform="translate(${s.x} ${s.y})">
      <rect x="-16" y="-16" width="32" height="32" rx="5"/>
      <text class="number">${j + 1}</text><text class="cost" y="28">${s.cost}万</text>${dots.join("")}
    </g>`;
  });

  return `<svg viewBox="0 0 ${MAP_WIDTH} ${MAP_HEIGHT}" role="group" aria-label="顧客と出店候補地の地図">
    ${[...streets, ...ranges, ...links, ...customerMarks, ...siteMarks].join("")}
  </svg>`;
}

function renderBudget(plan: Plan): string {
  const { budget } = state.problem;
  const cost = planCost(state.problem, plan);
  const over = cost > budget;
  return `<section>
    <h2>残予算</h2>
    <p class="big ${over ? "error" : ""}">${man(budget - cost)}</p>
    <meter min="0" max="${budget}" value="${cost}" aria-label="使った予算"></meter>
    <p class="note">予算 ${man(budget)} のうち ${man(cost)} を使用</p>
  </section>`;
}

function renderMenuTable(): string {
  const { menus, customers } = state.problem;
  const rows = menus.map(
    (menu, m) => `<tr><td>${chip(m)}${menu.name}</td>
      <td>${yen(menu.price)}</td><td>${man(menu.cost)}</td>
      <td>${customers.filter((c) => c.menu === m).length}人</td></tr>`,
  );
  return `<section>
    <h2>メニュー</h2>
    <table>
      <thead><tr><th>名前</th><th>価格</th><th>費用</th><th>顧客</th></tr></thead>
      <tbody>${rows.join("")}</tbody>
    </table>
    <p class="note">顧客は、欲しいメニューがある圏内の店のうち、最も近い店に1回だけ注文します。</p>
  </section>`;
}

function renderStores(): string {
  const { menus, sites } = state.problem;
  const rows = state.plan.map((stocked, j) => {
    if (!stocked) return "";
    const buttons = menus.map((menu, m) => {
      const on = stocked.includes(m);
      return `<button type="button" class="menu" id="menu-${j}-${m}" data-store="${j}" data-menu="${m}"
        aria-pressed="${on}" aria-label="店舗${j + 1}の${menu.name}" title="${menu.name} ${man(menu.cost)}"
        style="--menu:${MENU_COLORS[m]}">${menu.name[0]}</button>`;
    });
    return `<div class="store" data-site="${j}"><span>店舗${j + 1}<small>${man(sites[j].cost)}</small></span>
      <div class="menus">${buttons.join("")}</div></div>`;
  });
  return `<section><h2>店舗とメニュー</h2>
    <p class="note">地図の番号をクリックすると出店し、もう一度クリックすると取りやめます。揃えるメニューは下のボタンで選びます。今の配置で注文する顧客は薄くなります。</p>
    ${rows.join("")}</section>`;
}

function renderResult(evaluation: Evaluation): string {
  const count = (kind: string) => evaluation.outcomes.filter((o) => o.kind === kind).length;
  const { optimization } = state;
  const best = optimization.status === "done" ? optimization.result : null;

  let comparison = "";
  if (best) {
    const mySales = evaluate(state.problem, state.plan).sales;
    const bestSales = evaluate(state.problem, best.plan).sales;
    const name = best.optimal ? "最適な計画" : "暫定の計画";
    const message = best.optimal
      ? mySales === bestSales
        ? "あなたの計画は最適です。"
        : `最適な売上高まで、あと${yen(bestSales - mySales)}です。`
      : "時間内に最適と証明できなかったため、見つかった中で最も良い計画を表示しています。";
    comparison = `<section>
      <h2>計画を比べる</h2>
      <p>${message}</p>
      <div class="actions">
        <button type="button" id="show-mine" aria-pressed="${state.view === "mine"}">自分 ${yen(mySales)}</button>
        <button type="button" id="show-best" aria-pressed="${state.view === "best"}">${name} ${yen(bestSales)}</button>
      </div>
    </section>`;
  }

  return `<section>
    <h2>${state.view === "best" ? "最適化した計画の売上高" : "あなたの売上高"}</h2>
    <p class="big">${yen(evaluation.sales)}</p>
    <table><tbody>
      <tr><td>注文した（色付き）</td><td>${count("ordered")}人</td></tr>
      <tr><td>圏内の店にメニューがない（×印）</td><td>${count("noMenu")}人</td></tr>
      <tr><td>圏外（グレー）</td><td>${count("outOfRange")}人</td></tr>
    </tbody></table>
  </section>${comparison}`;
}

function renderActions(): string {
  if (state.view === "editing") {
    const over = remaining() < 0;
    return `<section>
      ${over ? `<p class="error">予算を${man(-remaining())}超えています。予算内に収めると配置を完了できます。</p>` : ""}
      <button type="button" class="primary" id="complete" ${over ? "disabled" : ""}>配置完了</button>
    </section>`;
  }
  const { optimization } = state;
  const optimizeButton =
    optimization.status === "done"
      ? ""
      : `<button type="button" class="primary" id="optimize" ${optimization.status === "running" ? "disabled" : ""}>${optimization.status === "running" ? "計算中…" : "最適化"}</button>`;
  const error =
    optimization.status === "failed" ? `<p class="error">${optimization.message}</p>` : "";
  return `<section>${error}<div class="actions">
    <button type="button" id="edit">修正する</button>${optimizeButton}</div></section>`;
}

function render() {
  const focusedId = document.activeElement?.id;
  const plan = shownPlan();
  const editing = state.view === "editing";
  const evaluation = evaluate(state.problem, plan);

  map.innerHTML = renderMap(plan, evaluation);
  panel.innerHTML = [
    editing ? "" : renderResult(evaluation),
    renderBudget(plan),
    editing ? renderStores() : "",
    renderActions(),
    renderMenuTable(),
  ].join("");
  applyHighlight();

  // 描き直しで失われるフォーカスを戻す
  if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
}

// ---- イベント ----

const siteOf = (event: Event) => {
  const target = (event.target as Element).closest<HTMLElement | SVGElement>("[data-site]");
  return target ? Number(target.dataset.site) : null;
};

for (const container of [map, panel]) {
  for (const type of ["pointerover", "focusin"]) {
    container.addEventListener(type, (event) => {
      const j = siteOf(event);
      if (j !== null) highlight(j);
    });
  }
}

map.addEventListener("click", (event) => {
  const j = siteOf(event);
  if (j !== null) toggleSite(j);
});

map.addEventListener("keydown", (event) => {
  const j = siteOf(event);
  if (j === null || (event.key !== "Enter" && event.key !== " ")) return;
  event.preventDefault();
  toggleSite(j);
});

panel.addEventListener("click", (event) => {
  const button = (event.target as Element).closest("button");
  if (button?.dataset.menu !== undefined) {
    toggleMenu(Number(button.dataset.store), Number(button.dataset.menu));
    return;
  }
  switch (button?.id) {
    case "complete":
    case "show-mine":
      setView("mine");
      break;
    case "show-best":
      setView("best");
      break;
    case "edit":
      setView("editing");
      break;
    case "optimize":
      optimize();
      break;
  }
});

element<HTMLFormElement>("problem-form").addEventListener("submit", (event) => {
  event.preventDefault();
  loadProblem(levelSelect.value as Level, Number(menusSelect.value), seedInput.valueAsNumber);
});

element("random").addEventListener("click", () =>
  loadProblem(levelSelect.value as Level, Number(menusSelect.value), randomSeed()),
);

levelSelect.innerHTML = Object.entries(LEVELS)
  .map(([key, { label }]) => `<option value="${key}">${label}</option>`)
  .join("");

menusSelect.innerHTML = Array.from({ length: MAX_MENUS - MIN_MENUS + 1 }, (_, k) => {
  const count = MIN_MENUS + k;
  return `<option value="${count}">${count}</option>`;
}).join("");

loadFromUrl();
