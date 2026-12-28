import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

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

const releaseAssets = (html) => [...html.matchAll(/(?:src|href)=["']?(\/assets\/[\w./-]+\.(?:js|css))/g)].map((match) => match[1]);
const builtHtml = await readFile(new URL("../dist/client/index.html", import.meta.url), "utf8");
const assets = releaseAssets(builtHtml);
if (!assets.some((asset) => asset.endsWith(".js")) || !assets.some((asset) => asset.endsWith(".css"))) {
  throw new Error("The built page is missing its JavaScript or stylesheet.");
}

async function verifyFrontend() {
  const home = await fetch(baseUrl, { cache: "no-store", headers: { accept: "text/html" } });
  if (!home.ok) throw new Error("Application root failed with HTTP " + home.status);
  const liveAssets = releaseAssets(await home.text());
  const missing = assets.filter((asset) => !liveAssets.includes(asset));
  if (missing.length) {
    const edge = home.headers.get("cf-cache-status") ?? "unspecified";
    throw new Error(`Production page is missing release assets ${missing.join(", ")}; served ${liveAssets.join(", ") || "none"} (edge cache: ${edge})`);
  }
  await Promise.all(assets.map(async (asset) => {
    const response = await fetch(new URL(asset, home.url));
    const expectedType = asset.endsWith(".css") ? "text/css" : "javascript";
    if (!response.ok || !response.headers.get("content-type")?.includes(expectedType)) {
      throw new Error(`Production asset did not load: ${asset} (HTTP ${response.status})`);
    }
  }));
}

// Allow the production endpoint to settle after the Worker version changes.
for (let attempt = 1; ; attempt++) {
  try {
    await verifyFrontend();
    break;
  } catch (error) {
    if (attempt === 7) throw error;
    console.log(`Waiting for production assets (${attempt}/6): ${error.message}`);
    await wait(5000);
  }
}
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

const megaCatalog = JSON.parse(await readFile(new URL("../shared/mega-catalog.json", import.meta.url), "utf8"));
const megaIds = Object.keys(megaCatalog).map(Number);
const megaForms = Object.values(megaCatalog).flat();
const megaArtworkIds = new Set(megaForms.map((form) => form.artworkId));
if (megaIds.length !== 87 || megaForms.length !== 96 || megaIds.some((id) => !Number.isInteger(id) || id < 1 || id > 1025)
    || megaArtworkIds.size !== 96 || [...megaArtworkIds].some((id) => !Number.isInteger(id) || id <= 1025)) {
  throw new Error("Unexpected release Mega Evolution catalog.");
}
const maxSpecies = JSON.parse(await readFile(new URL("../shared/dynamax-species.json", import.meta.url), "utf8"));
const gmaxCatalog = JSON.parse(await readFile(new URL("../shared/gigantamax-catalog.json", import.meta.url), "utf8"));
const gmaxForms = Object.values(gmaxCatalog).flat();
const gmaxImages = new Set(gmaxForms.map((form) => form.artworkId));
if (maxSpecies.length !== 661 || new Set(maxSpecies).size !== 661
    || maxSpecies.some((id) => !Number.isInteger(id) || id < 1 || id > 898 || [888, 889, 890].includes(id))
    || Object.keys(gmaxCatalog).length !== 32 || gmaxForms.length !== 34
    || Object.keys(gmaxCatalog).some((id) => !maxSpecies.includes(Number(id)))
    || gmaxImages.size !== 34 || [...gmaxImages].some((id) => !Number.isInteger(id) || id < 10195 || id > 10228)) {
  throw new Error("Unexpected release Dynamax or Gigantamax catalog.");
}
// Verify every Mega-capable species and the Arena column without reading any room records.
const battleQuery = `
SELECT (SELECT COUNT(blocked_characters) FROM arena_rooms WHERE 0) AS arena_schema_probe,
       COUNT(DISTINCT CASE WHEN CAST(external_id AS INTEGER) IN (${megaIds.join(",")}) THEN CAST(external_id AS INTEGER) END) AS mega_species,
       COUNT(DISTINCT CASE WHEN CAST(external_id AS INTEGER) IN (${maxSpecies.join(",")}) THEN CAST(external_id AS INTEGER) END) AS dynamax_species
FROM characters
WHERE is_active = 1`;
const [battleResponse] = JSON.parse(execFileSync("wrangler", [
  "d1", "execute", "family-reward-db-production", "--config", "wrangler.production.jsonc",
  "--remote", "--json", "--command", battleQuery,
], { encoding: "utf8" }));
if (battleResponse?.results?.[0]?.arena_schema_probe !== 0 || battleResponse?.results?.[0]?.mega_species !== megaIds.length
    || battleResponse?.results?.[0]?.dynamax_species !== maxSpecies.length) {
  throw new Error("Production battle schema or transformation catalog verification failed.");
}
console.log(`Production D1 verified: Arena block column and ${megaIds.length} Mega-capable Pokémon for ${megaForms.length} forms.`);
console.log(`Release Mega catalog verified: ${megaArtworkIds.size} distinct artwork references.`);
console.log(`Production Max catalog verified: ${maxSpecies.length} Dynamax Pokémon, ${Object.keys(gmaxCatalog).length} Gigantamax Pokémon, and ${gmaxImages.size} artwork references.`);
console.log("Production smoke test passed:", baseUrl);
