// Caches the read-only character & evolution catalog inside the Worker isolate
// in production to avoid re-scanning ~1,025 characters and ~600 evolution_paths
// on every shop, pokedex, gacha, adventure, arena, or raid request.
// In non-production (local dev / Vitest), always reads fresh from D1 so test
// fixtures and local edits are reflected immediately.
import type { EvolutionStep } from "../../shared/types";
import type { Env } from "../types";

export type CatalogCharacter = {
  id: string;
  external_id: string | null;
  name: string;
  slug: string;
  type_primary: string;
  type_secondary: string | null;
  image_url: string;
  price: number;
  rarity: string;
};

export type CatalogEvolution = {
  id: string;
  from_character_id: string;
  to_character_id: string;
  point_cost: number;
  via_form: string | null;
};

export type CatalogSnapshot = {
  characters: CatalogCharacter[];
  byId: Map<string, CatalogCharacter>;
  evolutionsByFrom: Map<string, EvolutionStep[]>;
  incomingByTo: Map<string, { evolves_from: string; evolves_via_form: string | null }>;
};

const PROD_TTL_MS = 10 * 60 * 1000;
let cached: { at: number; promise: Promise<CatalogSnapshot> } | null = null;

async function loadCatalog(env: Env): Promise<CatalogSnapshot> {
  const [charsRes, evosRes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id, external_id, name, slug, type_primary, type_secondary, image_url, price, rarity
       FROM characters
       WHERE is_active = 1
       ORDER BY CAST(external_id AS INTEGER) ASC, name ASC`,
    ),
    env.DB.prepare(
      `SELECT id, from_character_id, to_character_id, point_cost, via_form
       FROM evolution_paths
       ORDER BY id ASC`,
    ),
  ]);

  const characters = (charsRes.results ?? []) as CatalogCharacter[];
  const evolutions = (evosRes.results ?? []) as CatalogEvolution[];
  const byId = new Map<string, CatalogCharacter>(characters.map((c) => [c.id, c]));

  // Outgoing evolution steps sorted by target external_id, id (matches shop.ts order)
  const rawByFrom = new Map<string, EvolutionStep[]>();
  const incomingByTo = new Map<string, { evolves_from: string; evolves_via_form: string | null }>();

  for (const ep of evolutions) {
    const src = byId.get(ep.from_character_id);
    const dst = byId.get(ep.to_character_id);
    if (!src || !dst) continue;

    if (!incomingByTo.has(dst.id)) {
      incomingByTo.set(dst.id, { evolves_from: src.name, evolves_via_form: ep.via_form });
    }
    const list = rawByFrom.get(src.id) ?? [];
    list.push({
      from_character_id: src.id,
      id: dst.id,
      name: dst.name,
      image_url: dst.image_url,
      rarity: dst.rarity,
      type_primary: dst.type_primary,
      type_secondary: dst.type_secondary,
      cost: ep.point_cost,
      via_form: ep.via_form,
    });
    rawByFrom.set(src.id, list);
  }

  for (const list of rawByFrom.values()) {
    list.sort((a, b) => {
      const ae = Number(byId.get(a.id)?.external_id ?? 0);
      const be = Number(byId.get(b.id)?.external_id ?? 0);
      return ae - be || a.id.localeCompare(b.id);
    });
  }

  return { characters, byId, evolutionsByFrom: rawByFrom, incomingByTo };
}

export function getActiveCatalog(env: Env): Promise<CatalogSnapshot> {
  if (env.ENVIRONMENT !== "production") {
    return loadCatalog(env);
  }
  const now = Date.now();
  if (!cached || now - cached.at > PROD_TTL_MS) {
    const promise = loadCatalog(env).catch((err) => {
      cached = null;
      throw err;
    });
    cached = { at: now, promise };
  }
  return cached.promise;
}
