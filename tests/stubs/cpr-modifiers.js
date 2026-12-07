export default class CPRMod {
  static getAllModifiers(effects) {
    return Array.from(effects ?? []).flatMap((effect) => effect.mods ?? []);
  }

  static getRelevantMods(mods, key) {
    const slug = String(key ?? "");
    return (mods ?? []).filter((m) => m.key === key || m.key === `bonuses.${slug}` || m.sourceKey === slug);
  }
}
