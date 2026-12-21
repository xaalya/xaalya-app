import fs from "node:fs";
import path from "node:path";

const token = process.env.CF_ANALYTICS_TOKEN?.trim();
const accountId = (process.env.CF_ACCOUNT_ID || "94969a1b4fb22fd6c2fe64d45b6beaba").trim();
const host = (process.env.XAALYA_HOST || "xaalya.com").trim();
const lookbackDays = Number(process.env.LOOKBACK_DAYS || "21");
const outDir = (process.env.OUT_DIR || ".").trim();

if (!token) {
  console.error("Erreur : variable CF_ANALYTICS_TOKEN manquante.");
  process.exit(1);
}

const now = new Date();
const today = now.toISOString().slice(0, 10);
const startDate =
  process.env.START_DATE ||
  new Date(now.getTime() - lookbackDays * 24 * 60 * 60 * 1000).toISOString();
const endDate = process.env.END_DATE || now.toISOString();

const query = `
  query ($accountTag: String!, $host: String!, $start: Time!, $end: Time!) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        rumPageloadEventsAdaptiveGroups(
          filter: {
            requestHost: $host
            datetime_geq: $start
            datetime_leq: $end
          }
          limit: 100
          orderBy: [count_DESC]
        ) {
          count
          dimensions {
            countryName
            requestPath
          }
        }
      }
    }
  }
`;

const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    query,
    variables: {
      accountTag: accountId,
      host,
      start: startDate,
      end: endDate,
    },
  }),
});

if (!response.ok) {
  console.error(`Erreur HTTP Cloudflare : ${response.status} ${response.statusText}`);
  process.exit(1);
}

const payload = await response.json();
if (payload.errors?.length) {
  console.error("Erreurs GraphQL :", JSON.stringify(payload.errors));
  process.exit(1);
}

const rows =
  payload?.data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups ?? [];

const totalViews = rows.reduce((sum, row) => sum + Number(row?.count ?? 0), 0);

const csvLines = ["country,path,views,share_pct"];
for (const row of rows) {
  const country = String(row?.dimensions?.countryName ?? "").replace(/"/g, '""');
  const reqPath = String(row?.dimensions?.requestPath ?? "").replace(/"/g, '""');
  const views = Number(row?.count ?? 0);
  const sharePct = totalViews > 0 ? ((views / totalViews) * 100).toFixed(2) : "0.00";
  csvLines.push(`"${country}","${reqPath}",${views},${sharePct}`);
}

fs.mkdirSync(outDir, { recursive: true });
const csvPath = path.join(outDir, `xaalya-corridors-${today}.csv`);
fs.writeFileSync(csvPath, `${csvLines.join("\n")}\n`, "utf8");

console.log(`Export OK : ${csvPath} (${rows.length} lignes, total=${totalViews} vues)`);
