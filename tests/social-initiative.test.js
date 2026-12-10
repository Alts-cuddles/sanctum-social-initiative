import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MODULE_ID,
  SOCIAL_FLAG,
  INVESTIGATION_FLAG,
  isSocialCombat,
  isInvestigationCombat,
  combatModeUpdate,
  trackerToggleState,
  findCharismaticImpact,
} from "../scripts/social-initiative.js";
import { socialGetInitiativeRoll } from "../scripts/module.js";
import { CPRInitiative } from "./stubs/cpr-rolls.js";
import CPRMod from "./stubs/cpr-modifiers.js";
import SystemUtils from "./stubs/cpr-systemUtils.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const lang = JSON.parse(fs.readFileSync(path.join(root, "lang/en.json"), "utf8"));
const moduleJs = fs.readFileSync(path.join(root, "scripts/module.js"), "utf8");
const helpersJs = fs.readFileSync(path.join(root, "scripts/social-initiative.js"), "utf8");
const moduleJson = JSON.parse(fs.readFileSync(path.join(root, "module.json"), "utf8"));

let passed = 0;
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`ok - ${name}`);
    });
}

function localize(key) {
  if (!(key in lang)) throw new Error(`Missing lang key: ${key}`);
  return lang[key];
}

function flagsOf(social, investigation) {
  return {
    flags: {
      [MODULE_ID]: {
        ...(social ? { [SOCIAL_FLAG]: true } : {}),
        ...(investigation ? { [INVESTIGATION_FLAG]: true } : {}),
      },
    },
    getFlag(scope, key) {
      return this.flags?.[scope]?.[key];
    },
  };
}

function applyUpdate(combat, update) {
  const next = {
    flags: structuredClone(combat.flags ?? {}),
  };
  for (const [pathKey, value] of Object.entries(update)) {
    const parts = pathKey.split(".");
    let cur = next;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      if (typeof cur[part] !== "object" || cur[part] === null) cur[part] = {};
      cur = cur[part];
    }
    cur[parts[parts.length - 1]] = value;
  }
  next.getFlag = function getFlag(scope, key) {
    return this.flags?.[scope]?.[key];
  };
  return next;
}

/**
 * Stub of CPR 0.92.4 CPRCombatant.getInitiativeRoll for characters, mooks,
 * and other types used in these tests. Includes Speedware (bonuses.initiative)
 * and role initiative mods such as Solo Initiative Reaction.
 */
async function cprGetInitiativeRoll(formula) {
  const { actor } = this.token;
  let statName = "";
  let statValue = 0;
  switch (actor.type) {
    case "character":
    case "mook": {
      statName = SystemUtils.Localize("CPR.global.stats.ref");
      statValue = actor.getStat("ref");
      break;
    }
    case "blackIce": {
      statName = SystemUtils.Localize("CPR.global.generic.speed");
      statValue = actor.getStat("spd");
      break;
    }
    default:
      break;
  }
  const cprInitiative = CPRInitiative.create(actor.name, formula, statName, statValue);
  if (actor.type !== "demon" && actor.type !== "blackIce") {
    const effects = Array.from(actor.allApplicableEffects());
    const allMods = CPRMod.getAllModifiers(effects);
    const filteredMods = allMods.filter(
      (m) => !m.isSituational || (m.isSituational && m.onByDefault)
    );
    cprInitiative.addMod(CPRMod.getRelevantMods(filteredMods, "initiative"));
    let roleMods = [];
    actor.itemTypes.role.forEach((r) => {
      roleMods = roleMods.concat(r.getRoleMods("initiative", true));
    });
    roleMods = roleMods.filter(
      (m) => !m.isSituational || (m.isSituational && m.onByDefault)
    );
    cprInitiative.addMod(roleMods);
  }
  await cprInitiative.roll();
  return cprInitiative;
}

function makeActor() {
  return {
    name: "V",
    type: "character",
    getStat(stat) {
      return { ref: 8, cool: 6 }[stat];
    },
    allApplicableEffects() {
      return [
        {
          mods: [
            { key: "bonuses.initiative", value: 2, source: "Kerenzikov", isSituational: false },
            { key: "bonuses.charismaticImpact", value: 1, source: "Impact effect", isSituational: false },
          ],
        },
      ];
    },
    itemTypes: {
      role: [
        {
          system: {
            mainRoleAbility: "Combat Awareness",
            rank: 6,
            abilities: [{ name: "Initiative Reaction", rank: 3 }],
          },
          getRoleMods(kind) {
            if (kind !== "initiative") return [];
            return [{ value: 3, source: "Initiative Reaction", isSituational: false }];
          },
        },
        {
          system: {
            mainRoleAbility: "Charismatic Impact",
            rank: 4,
            abilities: [],
          },
          getRoleMods() {
            return [];
          },
        },
      ],
    },
  };
}

async function rollFor(combat, actor = makeActor(), type) {
  if (type) actor.type = type;
  const combatant = { token: { actor }, combat, actor };
  return socialGetInitiativeRoll.call(combatant, cprGetInitiativeRoll.bind(combatant), "1d10");
}

function sourcesOf(roll) {
  return roll.mods.map((m) => m.source);
}

const tests = [];
function add(name, fn) {
  tests.push(() => test(name, fn));
}

add("version is 2.4.1", () => {
  assert.equal(moduleJson.version, "2.4.1");
});

add("flag helpers: neither flag means normal combat", () => {
  assert.equal(isSocialCombat(null), false);
  assert.equal(isInvestigationCombat(null), false);
  assert.equal(isSocialCombat({ flags: {} }), false);
  assert.equal(isInvestigationCombat({ flags: {} }), false);
});

add("flag helpers: social flag on", () => {
  const combat = flagsOf(true, false);
  assert.equal(isSocialCombat(combat), true);
  assert.equal(isInvestigationCombat(combat), false);
});

add("flag helpers: investigation flag is sanctum-social-initiative.investigation", () => {
  assert.equal(INVESTIGATION_FLAG, "investigation");
  const combat = flagsOf(false, true);
  assert.equal(isInvestigationCombat(combat), true);
  assert.equal(isSocialCombat(combat), false);
  assert.equal(combat.getFlag(MODULE_ID, "investigation"), true);
});

add("turning investigation on turns social off", () => {
  const next = applyUpdate(flagsOf(true, false), combatModeUpdate("investigation", true));
  assert.equal(isInvestigationCombat(next), true);
  assert.equal(isSocialCombat(next), false);
});

add("turning social on turns investigation off", () => {
  const next = applyUpdate(flagsOf(false, true), combatModeUpdate("social", true));
  assert.equal(isSocialCombat(next), true);
  assert.equal(isInvestigationCombat(next), false);
});

add("turning investigation off leaves a normal combat", () => {
  const next = applyUpdate(flagsOf(false, true), combatModeUpdate("investigation", false));
  assert.equal(isInvestigationCombat(next), false);
  assert.equal(isSocialCombat(next), false);
});

add("turning social off does not enable investigation", () => {
  const next = applyUpdate(flagsOf(true, false), combatModeUpdate("social", false));
  assert.equal(isSocialCombat(next), false);
  assert.equal(isInvestigationCombat(next), false);
});

add("HUD-style social enable also clears investigation", () => {
  const next = applyUpdate(flagsOf(false, true), combatModeUpdate("social", true));
  assert.equal(isSocialCombat(next), true);
  assert.equal(isInvestigationCombat(next), false);
});

add("investigation toggle label is Investigation/Infiltration and icon is fa-magnifying-glass", () => {
  const [social, investigation] = trackerToggleState(flagsOf(false, false), localize);
  assert.equal(social.icon, '<i class="fas fa-comments"></i>');
  assert.match(social.tooltip, /Social initiative/);
  assert.equal(investigation.icon, '<i class="fas fa-magnifying-glass"></i>');
  assert.equal(investigation.active, false);
  assert.match(investigation.tooltip, /Investigation\/Infiltration/);
  assert.equal(lang["SIT.Investigation.Toggle.Enable"].includes("Investigation/Infiltration"), true);
  assert.equal(lang["SIT.Investigation.Toggle.Disable"].includes("Investigation/Infiltration"), true);
});

add("investigation toggle is active and labeled on when the flag is set", () => {
  const [, investigation] = trackerToggleState(flagsOf(false, true), localize);
  assert.equal(investigation.active, true);
  assert.match(investigation.tooltip, /Investigation\/Infiltration: on/);
});

add("social toggle labels are unchanged", () => {
  const [off] = trackerToggleState(flagsOf(false, false), localize);
  const [on] = trackerToggleState(flagsOf(true, false), localize);
  assert.equal(off.tooltip, lang["SIT.Toggle.Enable"]);
  assert.equal(on.tooltip, lang["SIT.Toggle.Disable"]);
  assert.equal(lang["SIT.HUD.Toggle"], "Toggle Social Initiative");
});

add("clicking the investigation toggle uses combatModeUpdate", () => {
  const combat = flagsOf(false, false);
  const [, investigation] = trackerToggleState(combat, localize);
  const next = applyUpdate(combat, combatModeUpdate(investigation.mode, investigation.nextEnabled));
  assert.equal(isInvestigationCombat(next), true);
  assert.equal(isSocialCombat(next), false);
});

add("normal combat roll is CPR initiative including Speedware and Solo reaction", async () => {
  const roll = await rollFor(flagsOf(false, false));
  assert.equal(roll.statName, "CPR.global.stats.ref");
  assert.equal(roll.statValue, 8);
  assert.equal(roll.modTotal, 5);
  assert.deepEqual(sourcesOf(roll), ["Kerenzikov", "Initiative Reaction"]);
  assert.equal(roll.total, 13);
  assert.equal(roll.rolled, true);
});

add("investigation roll equals normal CPR initiative, including Speedware and Solo reaction", async () => {
  const normal = await rollFor(flagsOf(false, false));
  const investigation = await rollFor(flagsOf(false, true));
  assert.equal(isInvestigationCombat(flagsOf(false, true)), true);
  assert.equal(investigation.statName, normal.statName);
  assert.equal(investigation.statValue, normal.statValue);
  assert.deepEqual(investigation.mods, normal.mods);
  assert.equal(investigation.total, normal.total);
  assert.equal(investigation.statName, "CPR.global.stats.ref");
  assert.ok(sourcesOf(investigation).includes("Kerenzikov"));
  assert.ok(sourcesOf(investigation).includes("Initiative Reaction"));
  assert.equal(sourcesOf(investigation).includes("Charismatic Impact"), false);
});

add("social roll is unchanged: COOL + Charismatic Impact, no Speedware or Solo reaction", async () => {
  const roll = await rollFor(flagsOf(true, false));
  assert.equal(roll.statName, "CPR.global.stats.cool");
  assert.equal(roll.statValue, 6);
  assert.ok(sourcesOf(roll).includes("Charismatic Impact"));
  assert.ok(sourcesOf(roll).includes("Impact effect"));
  assert.equal(sourcesOf(roll).includes("Kerenzikov"), false);
  assert.equal(sourcesOf(roll).includes("Initiative Reaction"), false);
  assert.equal(roll.modTotal, 5); // rank 4 + AE 1
  assert.equal(roll.total, 11);
});

add("if both flags were somehow set, social still wins the roll (wrapper only checks social)", async () => {
  const roll = await rollFor(flagsOf(true, true));
  assert.equal(roll.statName, "CPR.global.stats.cool");
  assert.equal(sourcesOf(roll).includes("Kerenzikov"), false);
});

add("Black ICE in investigation and social still uses CPR's original roll", async () => {
  const ice = { name: "Liche", type: "blackIce", getStat: () => 7, allApplicableEffects: () => [], itemTypes: { role: [] } };
  const social = await rollFor(flagsOf(true, false), ice, "blackIce");
  const investigation = await rollFor(flagsOf(false, true), { ...ice }, "blackIce");
  const normal = await rollFor(flagsOf(false, false), { ...ice }, "blackIce");
  assert.equal(social.statName, "CPR.global.generic.speed");
  assert.equal(social.statValue, 7);
  assert.deepEqual(social.mods, []);
  assert.deepEqual(investigation, social);
  assert.equal(investigation.statName, normal.statName);
  assert.equal(investigation.statValue, normal.statValue);
});

add("findCharismaticImpact is unchanged", () => {
  const role = (system) => ({ type: "role", system: { abilities: [], ...system } });
  const actor = (...roles) => ({ itemTypes: { role: roles } });
  assert.deepEqual(
    findCharismaticImpact(actor(role({ mainRoleAbility: "Charismatic Impact", rank: 4 }))),
    { name: "Charismatic Impact", rank: 4 }
  );
  assert.equal(findCharismaticImpact(actor(role({ mainRoleAbility: "Combat Awareness", rank: 6 }))), null);
});

add("module.js still overrides the roll only when the social flag is set", () => {
  assert.match(moduleJs, /if \(!isSocialCombat\(this\.combat\) \|\| !\["character", "mook"\]\.includes\(actor\?\.type\)\)/);
  assert.equal(/isInvestigationCombat\([^)]*\)[^\n]*return wrapped/.test(moduleJs), false);
  assert.match(moduleJs, /await combat\.update\(combatModeUpdate\(mode, true\)\)/);
  assert.match(moduleJs, /social: \{[^}]*isMode: isSocialCombat,/s);
  assert.match(moduleJs, /trackerToggleState/);
  assert.match(helpersJs, /fa-magnifying-glass/);
  assert.match(helpersJs, /INVESTIGATION_FLAG = "investigation"/);
});

add("V13 / CPR 0.93: the social roll is built with CPRInitiative.create (CPR's own way)", async () => {
  const { makeInitiative } = await import("../scripts/module.js");
  const calls = [];
  const orig = CPRInitiative.create;
  CPRInitiative.create = function create(...args) { calls.push(args); return orig.apply(this, args); };
  try {
    const r = makeInitiative("Rocker", "1d10", "COOL", 7);
    assert.deepEqual(calls, [["Rocker", "1d10", "COOL", 7]]);
    assert.equal(r.statValue, 7);
  } finally {
    CPRInitiative.create = orig;
  }
});

add("V12 / CPR 0.92.4 (no create): the social roll uses the constructor, as before", async () => {
  const { makeInitiative } = await import("../scripts/module.js");
  const orig = CPRInitiative.create;
  delete CPRInitiative.create;
  try {
    assert.equal(CPRInitiative.create, undefined);
    const r = makeInitiative("Rocker", "1d10", "COOL", 7);
    assert.ok(r instanceof CPRInitiative);
    assert.equal(r.name, "Rocker");
    assert.equal(r.formula, "1d10");
    assert.equal(r.statValue, 7);
  } finally {
    CPRInitiative.create = orig;
  }
});

for (const run of tests) {
  await run();
}

console.log(`${passed} tests passed`);
