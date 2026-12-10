/**
 * Token HUD tests for Sanctum Social Initiative 2.4.0.
 * Runs the real HUD code from scripts/module.js against a tiny DOM and Foundry stand-ins.
 * "Social (2.3.0)" checks compare against the 2.3.0 social button captured in tests/reference-2.3.0/.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MODULE_ID, hudTokenTogglePlan, combatModeUpdate } from "../scripts/social-initiative.js";
import { addTokenHudButton, toggleModeForTokens } from "../scripts/module.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const lang = JSON.parse(fs.readFileSync(path.join(root, "lang/en.json"), "utf8"));
const moduleJson = JSON.parse(fs.readFileSync(path.join(root, "module.json"), "utf8"));
const ref = await import(pathToFileURL(path.join(root, "tests/reference-2.3.0/module.js")).href);

/* ---------------- tiny DOM ---------------- */
class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this.attrs = {};
    this.listeners = {};
    this._class = "";
    this._html = "";
    this.title = "";
  }
  get className() { return this._class; }
  set className(v) { this._class = String(v); }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  append(child) { child.parent = this; this.children.push(child); }
  after(child) {
    const i = this.parent.children.indexOf(this);
    child.parent = this.parent;
    this.parent.children.splice(i + 1, 0, child);
  }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  click() {
    const ev = { prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const fn of this.listeners.click ?? []) fn(ev);
    return ev;
  }
  descendants() { return this.children.flatMap((c) => [c, ...c.descendants()]); }
  matchesOne(sel) {
    sel = sel.trim();
    let m;
    if ((m = sel.match(/^\[class\*='([^']+)'\]$/))) return this.className.includes(m[1]);
    if ((m = sel.match(/^\[([a-z-]+)(?:=['"]?([^'"\]]+)['"]?)?\]$/i))) {
      const v = this.getAttribute(m[1]);
      return v !== null && (m[2] === undefined || v === m[2]);
    }
    if (sel.startsWith(".")) {
      const classes = sel.split(".").filter(Boolean);
      const own = this.className.split(/\s+/);
      return classes.every((c) => own.includes(c));
    }
    return this.tagName === sel.toUpperCase();
  }
  matches(sel) { return sel.split(",").some((s) => this.matchesOne(s)); }
  querySelector(sel) { return this.descendants().find((d) => d.matches(sel)) ?? null; }
  closest(sel) {
    let n = this;
    while (n) { if (n.matches(sel)) return n; n = n.parent; }
    return null;
  }
  labels() {
    return this.children.map((c) => {
      const own = c.className.split(/\s+/).filter((x) => x.startsWith("sit-"));
      if (own.length) return own.join(" ");
      const inner = c.children.map((g) => g.className).join(" ") + " " + c.innerHTML;
      if (c.getAttribute("data-action") === "combat" || /combat|swords/.test(inner)) return "combat";
      if (c.getAttribute("data-action")) return c.getAttribute("data-action");
      return c.className || c.tagName.toLowerCase();
    });
  }
}
globalThis.HTMLElement = El;
globalThis.document = { createElement: (tag) => new El(tag) };

/** Foundry v12 Token HUD right column: config, combat (svg image), target, sort up/down. */
function makeHudHtml({ combatButton = true } = {}) {
  const form = new El("form");
  const left = new El("div"); left.className = "col left";
  const right = new El("div"); right.className = "col right";
  form.append(left); form.append(right);
  const mk = (action) => { const d = new El("div"); d.className = "control-icon"; d.setAttribute("data-action", action); return d; };
  right.append(mk("config"));
  if (combatButton) right.append(mk("combat"));
  right.append(mk("target"));
  right.append(mk("sort-up"));
  right.append(mk("sort-down"));
  return { form, right };
}

/* ---------------- Foundry stand-ins ---------------- */
function makeToken(id, { hidden = false } = {}) {
  return { id, actor: { id: `actor-${id}` }, document: { id, hidden } };
}

function makeCombat({ social = false, investigation = false, combatants = [] } = {}) {
  const flags = { [MODULE_ID]: {} };
  if (social) flags[MODULE_ID].social = true;
  if (investigation) flags[MODULE_ID].investigation = true;
  const combat = {
    flags,
    combatants: combatants.map((tokenId) => ({ id: `c-${tokenId}`, tokenId })),
    log: [],
    getFlag(scope, key) { return this.flags?.[scope]?.[key]; },
    async update(update) {
      this.log.push(["update", structuredClone(update)]);
      for (const [k, v] of Object.entries(update)) {
        const parts = k.split(".");
        let cur = this;
        for (const p of parts.slice(0, -1)) { cur[p] ??= {}; cur = cur[p]; }
        cur[parts.at(-1)] = v;
      }
    },
    async deleteEmbeddedDocuments(type, ids) {
      this.log.push(["delete", type, [...ids]]);
      this.combatants = this.combatants.filter((c) => !ids.includes(c.id));
    },
    async createEmbeddedDocuments(type, data) {
      this.log.push(["create", type, structuredClone(data)]);
      for (const d of data) this.combatants.push({ id: `c-${d.tokenId}`, tokenId: d.tokenId });
    },
  };
  return combat;
}

function setup({ isGM = true, combat = null, controlled = [] } = {}) {
  const created = [];
  globalThis.game = {
    user: { isGM },
    combat,
    i18n: { localize: (k) => { if (!(k in lang)) throw new Error(`Missing lang key ${k}`); return lang[k]; } },
  };
  globalThis.canvas = { tokens: { controlled }, scene: { id: "scene-1" } };
  globalThis.Combat = {
    async create(data) {
      created.push(structuredClone(data));
      const c = makeCombat();
      c.createdWith = data;
      globalThis.game.combat = c;
      return c;
    },
  };
  return { created };
}

const modeOf = (c) => ({
  social: Boolean(c?.flags?.[MODULE_ID]?.social),
  investigation: Boolean(c?.flags?.[MODULE_ID]?.investigation),
});
const members = (c) => c.combatants.map((x) => x.tokenId).sort();

/* ---------------- tests ---------------- */
let passed = 0;
const tests = [];
const add = (name, fn) => tests.push([name, fn]);

add("version is 2.4.1", () => {
  assert.equal(moduleJson.version, "2.4.1");
});

add("HUD shows Combat, Social, Investigation/Infiltration in that order (GM)", () => {
  setup();
  const { form, right } = makeHudHtml();
  addTokenHudButton({ object: makeToken("t1") }, form, { _id: "t1" });
  assert.deepEqual(right.labels(), ["config", "combat", "sit-hud-social", "sit-hud-investigation", "target", "sort-up", "sort-down"]);
});

add("Investigation HUD button uses fa-magnifying-glass and the Investigation/Infiltration tooltip", () => {
  setup();
  const { form, right } = makeHudHtml();
  addTokenHudButton({ object: makeToken("t1") }, form, { _id: "t1" });
  const btn = right.querySelector(".sit-hud-investigation");
  assert.equal(btn.innerHTML, '<i class="fas fa-magnifying-glass"></i>');
  assert.equal(btn.title, "Toggle Investigation/Infiltration");
  assert.equal(btn.className, "control-icon sit-hud-investigation");
  assert.equal(right.querySelector(".sit-hud-social").title, "Toggle Social Initiative");
});

add("rendering the HUD twice does not duplicate either button", () => {
  setup();
  const { form, right } = makeHudHtml();
  addTokenHudButton({ object: makeToken("t1") }, form, { _id: "t1" });
  addTokenHudButton({ object: makeToken("t1") }, form, { _id: "t1" });
  assert.equal(right.descendants().filter((d) => d.className.includes("sit-hud-")).length, 2);
});

add("players see neither HUD button", () => {
  setup({ isGM: false });
  const { form, right } = makeHudHtml();
  addTokenHudButton({ object: makeToken("t1") }, form, { _id: "t1" });
  assert.deepEqual(right.labels(), ["config", "combat", "target", "sort-up", "sort-down"]);
});

add("without a combat button both sit at the end of the right column, social first", () => {
  setup();
  const { form, right } = makeHudHtml({ combatButton: false });
  addTokenHudButton({ object: makeToken("t1") }, form, { _id: "t1" });
  assert.deepEqual(right.labels(), ["config", "target", "sort-up", "sort-down", "sit-hud-social", "sit-hud-investigation"]);
});

add("jQuery-style html argument works", () => {
  setup();
  const { form, right } = makeHudHtml();
  addTokenHudButton({ object: makeToken("t1") }, [form], { id: "t1" });
  assert.deepEqual(right.labels().slice(1, 4), ["combat", "sit-hud-social", "sit-hud-investigation"]);
});

add("Social (2.3.0): social button placement, icon, tooltip and class are unchanged", () => {
  setup();
  const a = makeHudHtml();
  const b = makeHudHtml();
  ref.addTokenHudButton({ object: makeToken("t1") }, a.form, { _id: "t1" });
  addTokenHudButton({ object: makeToken("t1") }, b.form, { _id: "t1" });
  const sa = a.right.querySelector(".sit-hud-social");
  const sb = b.right.querySelector(".sit-hud-social");
  assert.equal(sb.className, sa.className);
  assert.equal(sb.title, sa.title);
  assert.equal(sb.innerHTML, sa.innerHTML);
  const la = a.right.labels(); const lb = b.right.labels();
  assert.equal(la.indexOf("sit-hud-social"), lb.indexOf("sit-hud-social"));
});

add("active highlight: investigation button active only when token is in an Investigation/Infiltration encounter", () => {
  const cases = [
    { name: "no encounter", combat: null, active: false },
    { name: "normal combat, token in", combat: makeCombat({ combatants: ["t1"] }), active: false },
    { name: "social, token in", combat: makeCombat({ social: true, combatants: ["t1"] }), active: false },
    { name: "investigation, token in", combat: makeCombat({ investigation: true, combatants: ["t1"] }), active: true },
    { name: "investigation, token not in", combat: makeCombat({ investigation: true, combatants: ["t2"] }), active: false },
  ];
  for (const c of cases) {
    setup({ combat: c.combat });
    const { form, right } = makeHudHtml();
    addTokenHudButton({ object: makeToken("t1") }, form, { _id: "t1" });
    const btn = right.querySelector(".sit-hud-investigation");
    assert.equal(btn.className.includes(" active"), c.active, c.name);
  }
});

add("Social (2.3.0): social button active highlight unchanged", () => {
  for (const combat of [null, makeCombat({ combatants: ["t1"] }), makeCombat({ social: true, combatants: ["t1"] }), makeCombat({ investigation: true, combatants: ["t1"] }), makeCombat({ social: true })]) {
    setup({ combat });
    const a = makeHudHtml();
    const b = makeHudHtml();
    ref.addTokenHudButton({ object: makeToken("t1") }, a.form, { _id: "t1" });
    addTokenHudButton({ object: makeToken("t1") }, b.form, { _id: "t1" });
    assert.equal(b.right.querySelector(".sit-hud-social").className, a.right.querySelector(".sit-hud-social").className);
  }
});

async function clickHud(which, { isGM = true, combat = null, controlled = [], hudToken = makeToken("t1") }) {
  const env = setup({ isGM, combat, controlled });
  const { form, right } = makeHudHtml();
  addTokenHudButton({ object: hudToken }, form, { _id: hudToken.id });
  const btn = right.querySelector(which === "social" ? ".sit-hud-social" : ".sit-hud-investigation");
  const ev = btn.click();
  await new Promise((r) => setTimeout(r, 0));
  return { env, ev, combat: globalThis.game.combat };
}

async function clickRefSocial({ isGM = true, combat = null, controlled = [], hudToken = makeToken("t1") }) {
  const env = setup({ isGM, combat, controlled });
  const { form, right } = makeHudHtml();
  ref.addTokenHudButton({ object: hudToken }, form, { _id: hudToken.id });
  right.querySelector(".sit-hud-social").click();
  await new Promise((r) => setTimeout(r, 0));
  return { env, combat: globalThis.game.combat };
}

add("clicking the investigation button stops the event and adds the token, marking the encounter investigation", async () => {
  const combat = makeCombat();
  const { ev } = await clickHud("investigation", { combat });
  assert.equal(ev.prevented, true);
  assert.equal(ev.stopped, true);
  assert.deepEqual(modeOf(combat), { social: false, investigation: true });
  assert.deepEqual(members(combat), ["t1"]);
});

add("investigation button: no encounter -> creates an active encounter on the scene, marks it investigation, adds the token", async () => {
  const { env, combat } = await clickHud("investigation", { combat: null });
  assert.deepEqual(env.created, [{ scene: "scene-1", active: true }]);
  assert.deepEqual(modeOf(combat), { social: false, investigation: true });
  assert.deepEqual(members(combat), ["t1"]);
});

add("investigation button: token already in an investigation encounter -> removed, encounter stays investigation", async () => {
  const combat = makeCombat({ investigation: true, combatants: ["t1", "t2"] });
  await clickHud("investigation", { combat });
  assert.deepEqual(modeOf(combat), { social: false, investigation: true });
  assert.deepEqual(members(combat), ["t2"]);
  assert.equal(combat.log.some(([op]) => op === "update"), false, "no flag rewrite when already investigation");
});

add("investigation button: social encounter -> switches to investigation; token in it is removed (mirrors social)", async () => {
  const combat = makeCombat({ social: true, combatants: ["t1"] });
  await clickHud("investigation", { combat });
  assert.deepEqual(modeOf(combat), { social: false, investigation: true });
  assert.deepEqual(members(combat), []);
});

add("investigation button: social encounter, token not in it -> switches to investigation and adds the token", async () => {
  const combat = makeCombat({ social: true, combatants: ["t2"] });
  await clickHud("investigation", { combat });
  assert.deepEqual(modeOf(combat), { social: false, investigation: true });
  assert.deepEqual(members(combat), ["t1", "t2"]);
});

add("investigation button: normal combat, token in it -> marks investigation and removes the token (mirrors social)", async () => {
  const combat = makeCombat({ combatants: ["t1"] });
  await clickHud("investigation", { combat });
  assert.deepEqual(modeOf(combat), { social: false, investigation: true });
  assert.deepEqual(members(combat), []);
});

add("investigation button: uses all selected tokens; mixed -> selected members removed, others added", async () => {
  const combat = makeCombat({ combatants: ["t2"] });
  await clickHud("investigation", { combat, controlled: [makeToken("t1"), makeToken("t2", { hidden: true }), makeToken("t3")] });
  assert.deepEqual(modeOf(combat), { social: false, investigation: true });
  assert.deepEqual(members(combat), ["t1", "t3"]);
  const created = combat.log.find(([op]) => op === "create")[2];
  assert.deepEqual(created, [
    { tokenId: "t1", sceneId: "scene-1", actorId: "actor-t1", hidden: false },
    { tokenId: "t3", sceneId: "scene-1", actorId: "actor-t3", hidden: false },
  ]);
});

add("investigation button: hidden token keeps hidden: true on its combatant", async () => {
  const combat = makeCombat();
  await clickHud("investigation", { combat, hudToken: makeToken("h1", { hidden: true }) });
  assert.deepEqual(combat.log.find(([op]) => op === "create")[2], [{ tokenId: "h1", sceneId: "scene-1", actorId: "actor-h1", hidden: true }]);
});

add("investigation button does nothing for players", async () => {
  const combat = makeCombat();
  await toggleModeForTokens("investigation", makeToken("t1"));
  setup({ isGM: false, combat });
  await toggleModeForTokens("investigation", makeToken("t1"));
  assert.deepEqual(combat.log, []);
});

add("Social (2.3.0): social HUD click behaves exactly as in 2.3.0 in every encounter state", async () => {
  const scenarios = [
    { name: "no encounter", make: () => null },
    { name: "empty normal", make: () => makeCombat() },
    { name: "normal, token in", make: () => makeCombat({ combatants: ["t1"] }) },
    { name: "social, token in", make: () => makeCombat({ social: true, combatants: ["t1"] }) },
    { name: "social, token out", make: () => makeCombat({ social: true, combatants: ["t9"] }) },
    { name: "investigation, token in", make: () => makeCombat({ investigation: true, combatants: ["t1"] }) },
    { name: "investigation, token out", make: () => makeCombat({ investigation: true, combatants: ["t9"] }) },
  ];
  for (const s of scenarios) {
    const controlledSets = [[], [makeToken("t1"), makeToken("t2")]];
    for (const controlled of controlledSets) {
      const r = await clickRefSocial({ combat: s.make(), controlled });
      const refState = { mode: modeOf(r.combat), members: members(r.combat), log: r.combat?.log, created: r.env.created };
      const n = await clickHud("social", { combat: s.make(), controlled });
      const newState = { mode: modeOf(n.combat), members: members(n.combat), log: n.combat?.log, created: n.env.created };
      assert.deepEqual(newState, refState, `${s.name} / controlled=${controlled.length}`);
    }
  }
});

add("social HUD click on an investigation encounter still switches it to social", async () => {
  const combat = makeCombat({ investigation: true, combatants: ["t9"] });
  await clickHud("social", { combat });
  assert.deepEqual(modeOf(combat), { social: true, investigation: false });
  assert.deepEqual(members(combat), ["t1", "t9"]);
});

add("hudTokenTogglePlan: in -> remove, out -> add, mixed", () => {
  const combatants = [{ id: "c-a", tokenId: "a" }, { id: "c-b", tokenId: "b" }];
  assert.deepEqual(hudTokenTogglePlan(combatants, ["a"]), { toAdd: [], toRemove: ["c-a"] });
  assert.deepEqual(hudTokenTogglePlan(combatants, ["c"]), { toAdd: ["c"], toRemove: [] });
  assert.deepEqual(hudTokenTogglePlan(combatants, ["b", "c", "a"]), { toAdd: ["c"], toRemove: ["c-b", "c-a"] });
  assert.deepEqual(hudTokenTogglePlan(undefined, ["x"]), { toAdd: ["x"], toRemove: [] });
});

add("HUD mode flags use the same combatModeUpdate as the tracker toggles (one mode at a time)", () => {
  assert.deepEqual(combatModeUpdate("investigation", true), {
    [`flags.${MODULE_ID}.investigation`]: true,
    [`flags.${MODULE_ID}.social`]: false,
  });
  const src = fs.readFileSync(path.join(root, "scripts/module.js"), "utf8");
  assert.match(src, /await combat\.update\(combatModeUpdate\(mode, true\)\)/);
});

add("initiative roll code is unchanged from 2.3.0 (apart from the V12/V13 roll construction)", () => {
  const cur = fs.readFileSync(path.join(root, "scripts/module.js"), "utf8");
  const old = fs.readFileSync(path.join(root, "tests/reference-2.3.0/module.js"), "utf8");
  const slice = (s) => s.slice(s.indexOf("export async function socialGetInitiativeRoll"), s.indexOf("function trackerRoot"));
  // 2.4.1: the roll is built through makeInitiative (create() on CPR 0.93, the constructor on 0.92.4)
  assert.equal(slice(cur).replace("makeInitiative(", "new CPRInitiative("), slice(old));
});

for (const [name, fn] of tests) {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}
console.log(`${passed} token HUD tests passed`);
