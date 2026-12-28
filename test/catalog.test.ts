import { env, SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import type { EvolutionOption, EvolutionStep } from "../shared/types";
import { megaFormsFor } from "../shared/mega";
import { canDynamax, gigantamaxFormsFor } from "../shared/dynamax";

it("makes all 1,025 species collectible and exposes the Eevee, Applin and regional paths", async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO families (id, name) VALUES ('test-catalog', 'Catalog')"),
    env.DB.prepare("INSERT INTO users (id, email, display_name, role) VALUES ('catalog-user', 'catalog@example.test', 'Child', 'CHILD')"),
    env.DB.prepare("INSERT INTO children (id, family_id, user_id, display_name, points_balance) VALUES ('catalog-child', 'test-catalog', 'catalog-user', 'Child', 2000)"),
    env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES ('catalog-session', 'catalog-user', datetime('now', '+1 day'))"),
  ]);

  const headers = { cookie: "frg_session=catalog-session", origin: "https://example.test", "content-type": "application/json" };
  const get = (path: string) => SELF.fetch("https://example.test" + path, { headers });
  const post = (path: string, body: Record<string, string>) =>
    SELF.fetch("https://example.test" + path, { method: "POST", headers, body: JSON.stringify(body) });

  type DexEntry = { external_id: string; id: string; evolves_from: string | null; evolves_via_form: string | null };
  type ShopEntry = { id: string; evolutions: EvolutionStep[] };
  const dex = await (await get("/api/pokedex")).json<{ total: number; entries: DexEntry[] }>();
  expect(dex.total).toBe(1025);
  expect(dex.entries.map(({ external_id }) => external_id)).toEqual(Array.from({ length: 1025 }, (_, index) => String(index + 1)));
  const { characters: shop } = await (await get("/api/shop")).json<{ characters: ShopEntry[] }>();
  const reachable = new Set(shop.flatMap(({ id, evolutions }) => [id, ...evolutions.map((form) => form.id)]));
  expect(dex.entries.filter(({ id }) => !reachable.has(id))).toEqual([]);
  const megaSpecies = dex.entries.filter(({ external_id }) => megaFormsFor(external_id).length > 0);
  expect(megaSpecies).toHaveLength(87);
  expect(megaSpecies.flatMap(({ external_id }) => megaFormsFor(external_id))).toHaveLength(96);
  expect(dex.entries.filter(({ external_id }) => canDynamax(external_id))).toHaveLength(661);
  expect(dex.entries.flatMap(({ external_id }) => gigantamaxFormsFor(external_id))).toHaveLength(34);

  const eevee = shop.find(({ id }) => id === "char_eevee")!;
  const targets = ["char_vaporeon", "char_jolteon", "char_flareon", "char_espeon", "char_umbreon", "char_leafeon", "char_glaceon", "char_sylveon"];
  expect(eevee.evolutions.map(({ id }) => id)).toEqual(targets);
  expect(eevee.evolutions.every((step) => step.from_character_id === eevee.id)).toBe(true);

  const applin = shop.find(({ id }) => id === "char_applin")!;
  expect(applin.evolutions.map(({ from_character_id, id }) => [from_character_id, id])).toEqual([
    ["char_applin", "char_flapple"], ["char_applin", "char_appletun"],
    ["char_applin", "char_dipplin"], ["char_dipplin", "char_hydrapple"],
  ]);
  expect(dex.entries.find(({ id }) => id === "char_clodsire")).toMatchObject({
    evolves_from: "Wooper", evolves_via_form: "Paldean Wooper",
  });

  expect((await post("/api/shop/purchase", { characterId: eevee.id })).status).toBe(201);
  const { collection } = await (await get("/api/collection")).json<{
    collection: { child_character_id: string; evolution_options: EvolutionOption[] }[];
  }>();
  expect(collection).toHaveLength(1);
  expect(collection[0].evolution_options.map(({ id }) => id)).toEqual(targets);
  const result = await post("/api/collection/evolve", {
    childCharacterId: collection[0].child_character_id, targetCharacterId: "char_sylveon",
  });
  expect(result.status).toBe(201);
  expect(await result.json()).toMatchObject({ evolution: { from: "Eevee", to: "Sylveon", cost: 800 } });
});
