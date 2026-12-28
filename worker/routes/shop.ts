import type { Env } from "../types";
import { error, json } from "../lib/http";
import { getSessionUser } from "../lib/session";
import type { EvolutionStep } from "../../shared/types";

type ShopCharacter = {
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

async function evolutionChains(env: Env) {
  const result = await env.DB.prepare(
    `SELECT ep.from_character_id, c.id, c.name, c.image_url, c.rarity, c.type_primary, c.type_secondary,
            ep.point_cost AS cost, ep.via_form
     FROM evolution_paths ep JOIN characters c ON c.id = ep.to_character_id
     WHERE c.is_active = 1
     ORDER BY CAST(c.external_id AS INTEGER), c.id`,
  ).all<EvolutionStep>();
  const next = new Map<string, EvolutionStep[]>();
  for (const step of result.results) {
    const options = next.get(step.from_character_id) ?? [];
    options.push(step);
    next.set(step.from_character_id, options);
  }
  return (id: string) => {
    const steps: EvolutionStep[] = [];
    const visited = new Set<string>();
    function visit(fromId: string, ancestors: Set<string>) {
      if (visited.has(fromId)) return;
      visited.add(fromId);
      for (const step of next.get(fromId) ?? []) {
        if (ancestors.has(step.id)) continue;
        steps.push(step);
        visit(step.id, new Set([...ancestors, step.id]));
      }
    }
    visit(id, new Set([id]));
    return steps;
  };
}

export async function shopRoutes(request: Request, env: Env, pathname: string) {
  const user = await getSessionUser(request, env);
  if (!user) return error(401, "UNAUTHENTICATED", "Please sign in.");

  if ((pathname === "/api/shop" || pathname === "/api/characters") && request.method === "GET") {
    const result = await env.DB.prepare(
      `SELECT c.id, c.external_id, c.name, c.slug, c.type_primary, c.type_secondary, c.image_url, c.price, c.rarity,
              CASE WHEN cc.id IS NULL THEN 0 ELSE 1 END AS owned
       FROM characters c
       LEFT JOIN children child ON child.user_id = ?
       LEFT JOIN child_characters cc
         ON cc.child_id = child.id
        AND cc.character_id = c.id
        AND cc.status = 'OWNED'
       WHERE c.is_active = 1
         AND c.price > 0
       ORDER BY c.price ASC, c.name ASC`,
    ).bind(user.id).all<ShopCharacter & { owned: number }>();
    const chainOf = await evolutionChains(env);

    return json({ characters: result.results.map((character) => ({ ...character, evolutions: chainOf(character.id) })) });
  }

  return null;
}
