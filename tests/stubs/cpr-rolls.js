export class CPRInitiative {
  constructor(name, formula, statName, statValue) {
    this.name = name;
    this.formula = formula;
    this.statName = statName;
    this.statValue = statValue;
    this.mods = [];
    this.rolled = false;
    this.dialogOpened = false;
  }

  static create(name, formula, statName, statValue) {
    return new CPRInitiative(name, formula, statName, statValue);
  }

  addMod(mods) {
    if (!mods) return;
    const list = Array.isArray(mods) ? mods : [mods];
    this.mods.push(...list.filter(Boolean));
  }

  async handleRollDialog() {
    this.dialogOpened = true;
  }

  async roll() {
    this.rolled = true;
    this.modTotal = this.mods.reduce((sum, mod) => sum + (Number(mod.value) || 0), 0);
    this.total = (Number(this.statValue) || 0) + this.modTotal;
    return this;
  }
}

export default { CPRInitiative };
