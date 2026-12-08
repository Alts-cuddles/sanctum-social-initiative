/**
 * Pure helpers for Sanctum Social Initiative (no Foundry globals, so Node tests can import them).
 */

export const MODULE_ID = "sanctum-social-initiative";
export const SOCIAL_FLAG = "social";
export const INVESTIGATION_FLAG = "investigation";
export const CHARISMATIC_IMPACT = "Charismatic Impact";

function readFlag(combat, key) {
  if (!combat) return false;
  if (typeof combat.getFlag === "function") return Boolean(combat.getFlag(MODULE_ID, key));
  return Boolean(combat.flags?.[MODULE_ID]?.[key]);
}

/** True when the encounter carries this module's social flag. */
export function isSocialCombat(combat) {
  return readFlag(combat, SOCIAL_FLAG);
}

/** True when the encounter carries this module's investigation flag. */
export function isInvestigationCombat(combat) {
  return readFlag(combat, INVESTIGATION_FLAG);
}

/**
 * Combat update object that turns a mode on or off.
 * Modes are mutually exclusive: turning one on turns the other off.
 *
 * @param {"social"|"investigation"} mode
 * @param {boolean} enabled
 * @returns {object}
 */
export function combatModeUpdate(mode, enabled) {
  const on = Boolean(enabled);
  if (mode === "social") {
    const update = { [`flags.${MODULE_ID}.${SOCIAL_FLAG}`]: on };
    if (on) update[`flags.${MODULE_ID}.${INVESTIGATION_FLAG}`] = false;
    return update;
  }
  if (mode === "investigation") {
    const update = { [`flags.${MODULE_ID}.${INVESTIGATION_FLAG}`]: on };
    if (on) update[`flags.${MODULE_ID}.${SOCIAL_FLAG}`] = false;
    return update;
  }
  return {};
}


/**
 * Tracker-header toggle state for the current encounter.
 * `localize` is game.i18n.localize in Foundry, or a stand-in in tests.
 */
export function trackerToggleState(combat, localize) {
  const social = isSocialCombat(combat);
  const investigation = isInvestigationCombat(combat);
  return [
    {
      className: "sit-toggle",
      active: social,
      tooltipKey: social ? "SIT.Toggle.Disable" : "SIT.Toggle.Enable",
      tooltip: localize(social ? "SIT.Toggle.Disable" : "SIT.Toggle.Enable"),
      icon: '<i class="fas fa-comments"></i>',
      mode: "social",
      nextEnabled: !social,
    },
    {
      className: "sit-investigate-toggle",
      active: investigation,
      tooltipKey: investigation ? "SIT.Investigation.Toggle.Disable" : "SIT.Investigation.Toggle.Enable",
      tooltip: localize(investigation ? "SIT.Investigation.Toggle.Disable" : "SIT.Investigation.Toggle.Enable"),
      icon: '<i class="fas fa-magnifying-glass"></i>',
      mode: "investigation",
      nextEnabled: !investigation,
    },
  ];
}

/**
 * Membership changes for a token HUD mode button, the same for Social and
 * Investigation/Infiltration: a token already in the encounter is removed, any other token is added.
 * Returns combatant ids to delete and token ids to add.
 */
export function hudTokenTogglePlan(combatants, tokenIds) {
  const list = Array.from(combatants ?? []);
  const toAdd = [];
  const toRemove = [];
  for (const tokenId of tokenIds ?? []) {
    const existing = list.find((c) => c.tokenId === tokenId);
    if (existing) toRemove.push(existing.id);
    else toAdd.push(tokenId);
  }
  return { toAdd, toRemove };
}

/**
 * Highest Charismatic Impact rank on the actor's role items, read the same way
 * CPRRole.getRoleRoll reads role ranks (main ability on system.rank, sub-abilities
 * on system.abilities[].rank). Returns null when the actor doesn't have it.
 */
export function findCharismaticImpact(actor) {
  const roles = Array.from(actor?.itemTypes?.role ?? []);
  let best = null;
  for (const role of roles) {
    const sys = role.system ?? {};
    const candidates = [];
    if (sys.mainRoleAbility === CHARISMATIC_IMPACT) {
      candidates.push({ name: sys.mainRoleAbility, rank: Number.parseInt(sys.rank, 10) || 0 });
    }
    for (const ability of sys.abilities ?? []) {
      if (ability?.name === CHARISMATIC_IMPACT) {
        candidates.push({ name: ability.name, rank: Number.parseInt(ability.rank, 10) || 0 });
      }
    }
    for (const c of candidates) if (!best || c.rank > best.rank) best = c;
  }
  return best;
}
