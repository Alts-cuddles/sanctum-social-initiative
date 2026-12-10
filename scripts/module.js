/**
 * Sanctum Social Initiative
 *
 * In an encounter flagged as social, CPRCombatant.getInitiativeRoll is replaced by a
 * copy of CPR 0.92.4's (and 0.93's) own character/mook branch with four changes:
 *   1. The stat is COOL instead of REF.
 *   2. Active Effects on bonuses.initiative (Speedware) are not added.
 *   3. Role initiative mods (Solo Initiative Reaction) are not added.
 *   4. Charismatic Impact rank, plus Active Effects on bonuses.charismaticImpact, is added.
 * Investigation/Infiltration uses CPR's normal initiative roll unchanged; it only
 * sets a combat flag, a tracker label, and a magnifying-glass toggle.
 * Everything else is still CPR's normal initiative and the core Combat Tracker.
 */
import { CPRInitiative } from "/systems/cyberpunk-red-core/modules/rolls/cpr-rolls.js";
import CPRMod from "/systems/cyberpunk-red-core/modules/rolls/cpr-modifiers.js";
import SystemUtils from "/systems/cyberpunk-red-core/modules/utils/cpr-systemUtils.js";
import {
  MODULE_ID,
  isSocialCombat,
  isInvestigationCombat,
  combatModeUpdate,
  findCharismaticImpact,
  trackerToggleState,
  hudTokenTogglePlan,
} from "./social-initiative.js";

const TARGET = "CONFIG.Combatant.documentClass.prototype.getInitiativeRoll";

/**
 * Build the initiative roll the same way CPR's own getInitiativeRoll does:
 * CPR 0.93 (Foundry V13) uses CPRInitiative.create(...), because CPRInitiative now extends
 * Foundry's Roll and its constructor takes (formula, data, options); CPR 0.92.4 (V12) has no
 * create() and uses the constructor with the same four arguments.
 */
export function makeInitiative(name, formula, statName, statValue) {
  if (typeof CPRInitiative.create === "function") {
    return CPRInitiative.create(name, formula, statName, statValue);
  }
  return new CPRInitiative(name, formula, statName, statValue);
}

export async function socialGetInitiativeRoll(wrapped, formula) {
  const { actor } = this.token;
  if (!isSocialCombat(this.combat) || !["character", "mook"].includes(actor?.type)) {
    return wrapped(formula);
  }

  const cprInitiative = makeInitiative(
    actor.name,
    formula,
    SystemUtils.Localize("CPR.global.stats.cool"),
    actor.getStat("cool")
  );

  const impact = findCharismaticImpact(actor);
  if (impact) {
    const effects = Array.from(actor.allApplicableEffects());
    const allMods = CPRMod.getAllModifiers(effects);
    const filteredMods = allMods.filter(
      (m) => !m.isSituational || (m.isSituational && m.onByDefault)
    );
    cprInitiative.addMod([{ value: impact.rank, source: impact.name }]);
    cprInitiative.addMod(CPRMod.getRelevantMods(filteredMods, SystemUtils.slugify(impact.name)));
  }

  await cprInitiative.roll();
  return cprInitiative;
}

function registerWrapper() {
  if (globalThis.libWrapper) {
    libWrapper.register(MODULE_ID, TARGET, socialGetInitiativeRoll, "MIXED");
    return;
  }
  const proto = CONFIG.Combatant.documentClass.prototype;
  const original = proto.getInitiativeRoll;
  proto.getInitiativeRoll = function getInitiativeRoll(...args) {
    return socialGetInitiativeRoll.call(this, original.bind(this), ...args);
  };
}

function trackerRoot(html) {
  return html instanceof HTMLElement ? html : (html[0] || html);
}

function trackerNav(root) {
  return root?.querySelector?.("nav.encounters") || root?.find?.("nav.encounters")?.[0];
}

function addModeToggle(nav, { className, active, tooltip, icon, onClick }) {
  if (nav.querySelector(`.${className}`)) return;
  const button = document.createElement("a");
  button.className = `combat-button ${className}${active ? " active" : ""}`;
  button.dataset.tooltip = tooltip;
  button.innerHTML = icon;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    onClick();
  });
  nav.append(button);
}

/** GM-only toggles in the tracker header. */
function addTrackerToggles(app, html) {
  if (!game.user.isGM) return;
  const combat = app.viewed;
  if (!combat) return;
  const nav = trackerNav(trackerRoot(html));
  if (!nav) return;

  for (const toggle of trackerToggleState(combat, game.i18n.localize.bind(game.i18n))) {
    addModeToggle(nav, {
      className: toggle.className,
      active: toggle.active,
      tooltip: toggle.tooltip,
      icon: toggle.icon,
      onClick: () => combat.update(combatModeUpdate(toggle.mode, toggle.nextEnabled)),
    });
  }
}

/**
 * Token HUD mode buttons (GM only). Both work the same way:
 * clicking adds or removes the selected token(s) in the current encounter (creating one if needed)
 * and marks that encounter with the button's mode. Marking it switches the other mode off.
 */
const HUD_MODES = {
  social: {
    className: "sit-hud-social",
    icon: '<i class="fas fa-comments"></i>',
    tooltipKey: "SIT.HUD.Toggle",
    isMode: isSocialCombat,
  },
  investigation: {
    className: "sit-hud-investigation",
    icon: '<i class="fas fa-magnifying-glass"></i>',
    tooltipKey: "SIT.Investigation.HUD.Toggle",
    isMode: isInvestigationCombat,
  },
};

export async function toggleModeForTokens(mode, token) {
  if (!game.user.isGM) return;
  const tokens = canvas.tokens.controlled.length ? canvas.tokens.controlled : [token];
  if (!tokens.length) return;

  let combat = game.combat;
  if (!combat) {
    combat = await Combat.create({ scene: canvas.scene.id, active: true });
  }

  if (!HUD_MODES[mode].isMode(combat)) {
    await combat.update(combatModeUpdate(mode, true));
  }

  const { toAdd, toRemove } = hudTokenTogglePlan(combat.combatants, tokens.map((t) => t.id));
  const addData = toAdd.map((tokenId) => {
    const t = tokens.find((tok) => tok.id === tokenId);
    return { tokenId: t.id, sceneId: canvas.scene.id, actorId: t.actor?.id, hidden: t.document.hidden };
  });

  if (toRemove.length) await combat.deleteEmbeddedDocuments("Combatant", toRemove);
  if (addData.length) await combat.createEmbeddedDocuments("Combatant", addData);
}

function hudColumn(html) {
  const root = html instanceof HTMLElement ? html : (html[0] || html);
  // Robust column finder for different Foundry versions
  return root.querySelector(".col.right")
    || root.querySelector(".column.right")
    || root.querySelector(".right")
    || root.querySelector("[class*='right']")
    || root;
}

function makeHudButton(mode, hud, tokenId) {
  const spec = HUD_MODES[mode];
  const combat = game.combat;
  const active = combat && spec.isMode(combat) && combat.combatants.some(c => c.tokenId === tokenId);

  const button = document.createElement("div");
  button.className = `control-icon ${spec.className}${active ? " active" : ""}`;
  button.title = game.i18n.localize(spec.tooltipKey);
  button.innerHTML = spec.icon;
  button.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    toggleModeForTokens(mode, hud.object);
  });
  return button;
}

export function addTokenHudButton(hud, html, data) {
  if (!game.user.isGM) return;
  const col = hudColumn(html);
  if (!col) return;
  const tokenId = data._id || data.id || hud.object?.id;

  // Social: prefer placing after the combat button
  if (!col.querySelector(".sit-hud-social")) {
    const socialButton = makeHudButton("social", hud, tokenId);
    const combatIcon = col.querySelector(".fa-swords, .fa-fist-raised, [data-action='combat']");
    const combatBtn = combatIcon?.closest(".control-icon");
    if (combatBtn) {
      combatBtn.after(socialButton);
    } else {
      col.append(socialButton);
    }
  }

  // Investigation/Infiltration: right under the social button (else after combat)
  if (!col.querySelector(".sit-hud-investigation")) {
    const investigationButton = makeHudButton("investigation", hud, tokenId);
    const socialBtn = col.querySelector(".sit-hud-social");
    const combatIcon = col.querySelector(".fa-swords, .fa-fist-raised, [data-action='combat']");
    const combatBtn = combatIcon?.closest(".control-icon");
    if (socialBtn) {
      socialBtn.after(investigationButton);
    } else if (combatBtn) {
      combatBtn.after(investigationButton);
    } else {
      col.append(investigationButton);
    }
  }
}

Hooks.once("setup", registerWrapper);
Hooks.on("renderCombatTracker", addTrackerToggles);
Hooks.on("renderTokenHUD", addTokenHudButton);
