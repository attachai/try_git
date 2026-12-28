import type { Env } from "../types";
import { error, json } from "../lib/http";
import { getSessionUser } from "../lib/session";
import { getActiveCatalog } from "../lib/catalog-cache";
import type { EvolutionStep } from "../../shared/types";

function buildChain(evolutionsByFrom: Map<string, EvolutionStep[]>, id: string): EvolutionStep[] {
  const steps: EvolutionStep[] = [];
  const visited = new Set<string>();
  function visit(fromId: string, ancestors: Set<string>) {
    if (visited.has(fromId)) return;
    visited.add(fromId);
    for (const step of evolutionsByFrom.get(fromId) ?? []) {
      if (ancestors.has(step.id)) continue;
      steps.push(step);
      visit(step.id, new Set([...ancestors, step.id]));
    }
  }
  visit(id, new Set([id]));
  return steps;
}

export async function shopRoutes(request: Request, env: Env, pathname: string) {
  const user = await getSessionUser(request, env);
  if (!user) return error(401, "UNAUTHENTICATED", "Please sign in.");

  if ((pathname === "/api/shop" || pathname === "/api/characters") && request.method === "GET") {
    const [catalog, ownedRows] = await Promise.all([
      getActiveCatalog(env),
      env.DB.prepare(
        `SELECT cc.character_id
         FROM children child
         JOIN child_characters cc ON cc.child_id = child.id AND cc.status = 'OWNED'
         WHERE child.user_id = ?`,
      ).bind(user.id).all<{ character_id: string }>(),
    ]);
    const owned = new Set(ownedRows.results.map((r) => r.character_id));
    const purchasable = catalog.characters
      .filter((c) => c.price > 0)
      .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));

    return json({
      characters: purchasable.map((character) => ({
        ...character,
        owned: owned.has(character.id) ? 1 : 0,
        evolutions: buildChain(catalog.evolutionsByFrom, character.id),
      })),
    });
  }

  return null;
}
