// eslint.config.js : analyse statique du JavaScript du dépôt (npm run lint).
//
// Les scripts de la racine sont chargés tels quels par les pages (balises <script>) et, pour
// certains, aussi par Node (tests Jest, scripts de mise à jour) : ils voient donc les deux
// environnements. Les Pages Functions et le worker Cloudflare sont des modules ES.
const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  {
    ignores: ["node_modules/**", "dist/**", "coverage/**", "exports/**"],
  },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // Les blocs catch vides et les paramètres non utilisés sont fréquents et voulus ici
      // (stockage local indisponible, signatures imposées) : signalés sans bloquer.
      "no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }],
      "no-empty": ["warn", { allowEmptyCatch: true }],
    },
  },
  {
    files: ["functions/**/*.js", "workers/**/*.js"],
    languageOptions: {
      sourceType: "module",
      globals: { ...globals.serviceworker },
    },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { sourceType: "module", globals: { ...globals.node } },
  },
  {
    files: ["**/*.test.js"],
    languageOptions: { globals: { ...globals.jest } },
  },
];
