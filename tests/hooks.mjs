import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const stubDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "stubs");
const stubs = {
  "/systems/cyberpunk-red-core/modules/rolls/cpr-rolls.js": "cpr-rolls.js",
  "/systems/cyberpunk-red-core/modules/rolls/cpr-modifiers.js": "cpr-modifiers.js",
  "/systems/cyberpunk-red-core/modules/utils/cpr-systemUtils.js": "cpr-systemUtils.js",
};

globalThis.Hooks = {
  once() {},
  on() {},
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const file = stubs[specifier];
    if (file) {
      return {
        shortCircuit: true,
        url: pathToFileURL(path.join(stubDir, file)).href,
      };
    }
    return nextResolve(specifier, context);
  },
});
