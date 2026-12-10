# Sanctum Social Initiative

Social initiative for **Cyberpunk RED** on **Foundry VTT**.

A social encounter is a normal combat encounter with one flag. Initiative is CPR's normal initiative with four changes:

1. Uses **COOL** instead of REF.
2. **Speedware** adds nothing.
3. **Solo Initiative Reaction** adds nothing.
4. **Charismatic Impact** rank is added (plus any Active Effect on `bonuses.charismaticImpact`).

**Investigation/Infiltration** is a second, mutually exclusive encounter mode. Its initiative roll is exactly CPR's normal combat initiative. The only differences are the label and a magnifying-glass toggle in the combat tracker and on the token right-click menu.

Everything else stays normal CPR initiative.

## Install

Download the repo as a zip, unzip it into `Data/modules/sanctum-social-initiative/`, then enable the module in Manage Modules.

## Usage

1. Create an encounter and add tokens as normal.
2. As GM, click the speech-bubble button in the combat tracker header to mark it social (highlighted when on). Click the magnifying-glass button to mark it as Investigation/Infiltration instead. Only one mode can be on at a time. Click the highlighted button again to switch back to normal combat.
3. Roll initiative as normal.

You can also right-click a token: the speech-bubble button on the token menu (under the Combat button) adds or removes the selected token(s) and marks the encounter social, and the magnifying-glass button right under it does the same for Investigation/Infiltration.

If you switch after rolling, reset and re-roll.

## Changelog

### 2.4.1
- Works on Foundry V12 with CPR 0.92.4 and Foundry V13 with CPR 0.93. On CPR 0.93 the social roll is built with `CPRInitiative.create(...)`, the same way CPR 0.93 builds its own initiative roll (0.93's constructor takes a dice formula, so the old call read the actor's name as the formula). V12 is unchanged. Manifest: verified 13, maximum 13.

### 2.4.0
- Added a magnifying-glass **Investigation/Infiltration** button to the token right-click menu, right under the Social speech-bubble button. Like the Social button, it adds or removes the selected token(s) in the current encounter (creating one if needed) and marks that encounter as Investigation/Infiltration, switching Social off. It is highlighted when the token is in an Investigation/Infiltration encounter. Investigation/Infiltration still rolls normal CPR combat initiative.

## License

MIT. See [LICENSE](LICENSE).
