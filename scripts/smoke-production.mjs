import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

const baseUrl = process.env.CLOUDFLARE_PRODUCTION_URL?.replace(/\/$/, "");
if (!baseUrl) {
  throw new Error("CLOUDFLARE_PRODUCTION_URL is required for smoke testing.");
}

const health = await fetch(baseUrl + "/api/health", {
  headers: { accept: "application/json" },
});

if (!health.ok) {
  throw new Error("Health check failed with HTTP " + health.status);
}

const body = await health.json();
if (!body?.ok) {
  throw new Error("Health endpoint did not return ok=true");
}

const home = await fetch(baseUrl, { cache: "no-store" });
if (!home.ok) {
  throw new Error("Application root failed with HTTP " + home.status);
}

const builtHtml = await readFile(new URL("../dist/client/index.html", import.meta.url), "utf8");
const assets = [...builtHtml.matchAll(/(?:src|href)="(\/assets\/[^"\s]+\.(?:js|css))"/g)].map((match) => match[1]);
if (!assets.some((asset) => asset.endsWith(".js")) || !assets.some((asset) => asset.endsWith(".css"))) {
  throw new Error("The built page is missing its JavaScript or stylesheet.");
}

const liveHtml = await home.text();
await Promise.all(assets.map(async (asset) => {
  if (!liveHtml.includes(asset)) throw new Error("Production page is missing the release asset " + asset);
  const response = await fetch(new URL(asset, home.url));
  const expectedType = asset.endsWith(".css") ? "text/css" : "javascript";
  if (!response.ok || !response.headers.get("content-type")?.includes(expectedType)) {
    throw new Error("Production asset failed the HTTP or content type check: " + asset);
  }
}));
console.log("Production frontend verified:", assets.join(", "));

const catalogQuery = `
WITH RECURSIVE reachable(id) AS (
  SELECT id FROM characters WHERE is_active = 1 AND price > 0
  UNION
  SELECT path.to_character_id
  FROM evolution_paths path
  JOIN reachable ON reachable.id = path.from_character_id
  JOIN characters target ON target.id = path.to_character_id AND target.is_active = 1
)
SELECT COUNT(*) AS species,
       COUNT(DISTINCT CAST(c.external_id AS INTEGER)) AS dex_numbers,
       SUM(EXISTS (SELECT 1 FROM reachable WHERE reachable.id = c.id)) AS obtainable,
       (SELECT COUNT(*)
        FROM evolution_paths path
        JOIN characters source ON source.id = path.from_character_id AND source.is_active = 1
        JOIN characters target ON target.id = path.to_character_id AND target.is_active = 1
        WHERE source.id = 'char_eevee'
          AND target.id IN ('char_vaporeon', 'char_jolteon', 'char_flareon', 'char_espeon',
                            'char_umbreon', 'char_leafeon', 'char_glaceon', 'char_sylveon')) AS eevee_choices
FROM characters c
WHERE c.is_active = 1 AND CAST(c.external_id AS INTEGER) BETWEEN 1 AND 1025`;

const [catalogResponse] = JSON.parse(execFileSync("wrangler", [
  "d1", "execute", "family-reward-db-production", "--config", "wrangler.production.jsonc",
  "--remote", "--json", "--command", catalogQuery,
], { encoding: "utf8" }));
const catalog = catalogResponse?.results?.[0];
if (catalog?.species !== 1025 || catalog.dex_numbers !== 1025 || catalog.obtainable !== 1025 || catalog.eevee_choices !== 8) {
  throw new Error("Unexpected production catalog: " + JSON.stringify(catalog));
}

console.log("Production D1 verified: 1,025 obtainable Pokémon and eight Eevee evolutions.");
console.log("Production smoke test passed:", baseUrl);
