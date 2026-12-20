#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$APP_DIR/exports"
WORKER_URL="${WORKER_URL:-https://xaalya-store-telemetry.xaalya.workers.dev/stats}"
FROM_VAL="${FROM:-}"
TO_VAL="${TO:-}"

mkdir -p "$OUT_DIR"

if [ -z "${STATS_TOKEN:-}" ]; then
  echo "Erreur : STATS_TOKEN est vide. Exécutez d'abord : export STATS_TOKEN=\"votre_jeton\"" >&2
  return 1 2>/dev/null || exit 1
fi

REQUEST_URL="$(node -e '
  const baseUrl = process.argv[1];
  const fromVal = process.argv[2];
  const toVal = process.argv[3];
  const url = new URL(baseUrl);
  if (fromVal && fromVal.trim() !== "") {
    url.searchParams.set("from", fromVal.trim());
  }
  if (toVal && toVal.trim() !== "") {
    url.searchParams.set("to", toVal.trim());
  }
  process.stdout.write(url.toString());
' "$WORKER_URL" "$FROM_VAL" "$TO_VAL")"

TMP_RAW="$(mktemp)"
cleanup() {
  rm -f "$TMP_RAW"
}
trap cleanup EXIT

if ! curl -fsS -H "Authorization: Bearer $STATS_TOKEN" "$REQUEST_URL" -o "$TMP_RAW"; then
  echo "Erreur : échec de la requête vers $REQUEST_URL" >&2
  return 1 2>/dev/null || exit 1
fi

if [ ! -s "$TMP_RAW" ]; then
  echo "Erreur : réponse vide reçue de $REQUEST_URL" >&2
  return 1 2>/dev/null || exit 1
fi

if ! node -e '
  const fs = require("fs");
  const raw = fs.readFileSync(process.argv[1], "utf8");
  const data = JSON.parse(raw);
  if (!data || !Array.isArray(data.rows)) {
    process.exit(1);
  }
' "$TMP_RAW"; then
  echo "Erreur : la réponse de /stats n'\''est pas un JSON valide contenant rows[]." >&2
  head -c 200 "$TMP_RAW" >&2
  echo "" >&2
  return 1 2>/dev/null || exit 1
fi

PAIRS=(
  "EUR/XOF:csv"
  "EUR/XAF:csv"
  "EUR/MAD:csv"
  "EUR/NGN:csv"
  "USD/NGN:csv"
  "USD/XOF:csv"
  "USD/KES:csv"
  "GBP/NGN:csv"
  "GBP/GHS:csv"
  "GBP/KES:json"
)

for entry in "${PAIRS[@]}"; do
  corridor="${entry%%:*}"
  fmt="${entry##*:}"
  safe_name="${corridor//\//-}"
  out_file="$OUT_DIR/stats-${safe_name}.${fmt}"
  tmp_file="${out_file}.tmp"

  if node -e '
    const fs = require("fs");
    const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const corridor = process.argv[2];
    const fmt = process.argv[3];
    const rows = data.rows.filter((r) => String(r.corridor || "").toUpperCase().replace(/-/g, "/") === corridor);

    if (fmt === "json") {
      const payload = JSON.stringify({
        corridor,
        generatedAt: data.generatedAt || null,
        filters: data.filters || null,
        totalClicks: rows.reduce((acc, r) => acc + Number(r.clicks || 0), 0),
        rows
      }, null, 2) + "\n";
      fs.writeFileSync(process.argv[4], payload, "utf8");
    } else {
      const esc = (v) => {
        const s = v === null || v === undefined ? "" : String(v);
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, "\"\"")}"` : s;
      };
      const header = "day,weekday,corridor,category,sub_vertical,item_id,partner_id,amount_band,clicks";
      const lines = rows.map((r) => [
        esc(r.day),
        esc(r.weekday),
        esc(r.corridor),
        esc(r.category),
        esc(r.subVertical),
        esc(r.itemId),
        esc(r.partnerId),
        esc(r.amountBand),
        esc(r.clicks)
      ].join(","));
      fs.writeFileSync(process.argv[4], [header, ...lines].join("\n") + "\n", "utf8");
    }
  ' "$TMP_RAW" "$corridor" "$fmt" "$tmp_file"; then
    mv "$tmp_file" "$out_file"
    echo "OK : $out_file ($(wc -c < "$out_file") octets)"
  else
    rm -f "$tmp_file"
    echo "Échec génération pour $corridor ($fmt)" >&2
  fi
done
