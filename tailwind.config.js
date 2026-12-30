/** @type {import('tailwindcss').Config} */
// Même configuration que celle déclarée dans chaque page pour le CDN (Tailwind 3.4.17).
module.exports = {
  content: ["./*.html", "./*.js", "./xaalya&dash&control/*.html", "./xaalya&dash&control/*.js",
    "./rapports/*.html",
    "./scripts/site/*.js"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: { 400: "#34d399", 500: "#10b981", 600: "#059669" },
        // Bleu marine de l'interface (fonds, bordures, textes secondaires).
        navy: {
          50: "#f2f5fa", 100: "#e3e9f4", 200: "#c7d3e8", 300: "#b4c5e1", 400: "#8ea6cc",
          500: "#6b88b5", 600: "#48638f", 700: "#344b72", 800: "#233859", 900: "#172848", 950: "#0c1a33",
        },
      },
      // Tailles agrandies pour la lisibilité (avant : 12, 14 et 16 px).
      // "2xs" remplace les anciennes tailles de 9 et 10 px des badges.
      fontSize: {
        "2xs": ["0.75rem", { lineHeight: "1.125rem" }],
        xs: ["0.875rem", { lineHeight: "1.25rem" }],
        sm: ["0.9375rem", { lineHeight: "1.5rem" }],
        base: ["1.0625rem", { lineHeight: "1.75rem" }],
      },
    },
  },
  plugins: [],
};
