import { z } from "zod";
import type { EvolutionOption } from "../../shared/types";
import type { Env } from "../types";
import { error, json, readJson } from "../lib/http";
import { getSessionUser } from "../lib/session";
import { getActiveCatalog } from "../lib/catalog-cache";

const characterActionSchema = z.object({
  characterId: z.string().min(1),
});

const evolveSchema = z.object({
  childCharacterId: z.string().min(1),
  targetCharacterId: z.string().min(1).optional(),
});

async function currentChild(env: Env, userId: string) {
  return env.DB.prepare(
    "SELECT id, display_name, points_balance, buddy_character_id FROM children WHERE user_id = ?",
  ).bind(userId).first<{ id: string; display_name: string; points_balance: number; buddy_character_id: string | null }>();
}

function dbError(cause: unknown) {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (message.includes("INSUFFICIENT_POINTS")) {
    return error(409, "INSUFFICIENT_POINTS", "คะแนนสะสมไม่พอ");
  }
  if (message.includes("UNIQUE constraint failed")) {
    return error(409, "ALREADY_OWNED", "มีตัวละครนี้อยู่ใน Collection แล้ว");
  }
  throw cause;
}

export async function collectionRoutes(request: Request, env: Env, pathname: string) {
  const user = await getSessionUser(request, env);
  if (!user) return error(401, "UNAUTHENTICATED", "Please sign in.");
  if (user.role !== "CHILD") return error(403, "FORBIDDEN", "Child role required.");

  const child = await currentChild(env, user.id);
  if (!child) return error(404, "CHILD_NOT_FOUND", "Child profile not found.");

  if (pathname === "/api/collection" && request.method === "GET") {
    const [catalog, ownedRows] = await Promise.all([
      getActiveCatalog(env),
      env.DB.prepare(
        `SELECT id AS child_character_id, character_id, acquired_at, acquisition_type, level, xp, nickname, friendship
         FROM child_characters
         WHERE child_id = ? AND status = 'OWNED'
         ORDER BY acquired_at DESC`,
      ).bind(child.id).all<{
        child_character_id: string;
        character_id: string;
        acquired_at: string;
        acquisition_type: string;
        level: number;
        xp: number;
        nickname: string | null;
        friendship: number;
      }>(),
    ]);

    const collection = ownedRows.results
      .map((row) => {
        const c = catalog.byId.get(row.character_id);
        if (!c) return null;
        const evolution_options: EvolutionOption[] = (catalog.evolutionsByFrom.get(c.id) ?? []).map(
          ({ from_character_id: _from, ...option }) => option,
        );
        const single = evolution_options.length === 1 ? evolution_options[0] : null;
        return {
          child_character_id: row.child_character_id,
          acquired_at: row.acquired_at,
          acquisition_type: row.acquisition_type,
          level: row.level,
          xp: row.xp,
          nickname: row.nickname,
          friendship: row.friendship,
          is_buddy: child.buddy_character_id === row.child_character_id,
          character_id: c.id,
          external_id: c.external_id,
          name: c.name,
          slug: c.slug,
          type_primary: c.type_primary,
          type_secondary: c.type_secondary,
          image_url: c.image_url,
          rarity: c.rarity,
          evolution_options,
          to_character_id: single?.id ?? null,
          evolution_cost: single?.cost ?? null,
          evolution_name: single?.name ?? null,
          evolution_image_url: single?.image_url ?? null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    return json({ child, collection });
  }

  if (pathname === "/api/shop/purchase" && request.method === "POST") {
    const parsed = characterActionSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_REQUEST", "Invalid character.");

    const character = await env.DB.prepare(
      "SELECT id, name, price FROM characters WHERE id = ? AND is_active = 1 AND price > 0",
    ).bind(parsed.data.characterId).first<{ id: string; name: string; price: number }>();

    if (!character) return error(404, "CHARACTER_NOT_FOUND", "Character is not available.");

    const ledgerId = crypto.randomUUID();
    const ownedId = crypto.randomUUID();
    const purchaseId = crypto.randomUUID();

    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO point_transactions
             (id, child_id, created_by, transaction_type, points, reason, reference_type, reference_id)
           VALUES (?, ?, ?, 'PURCHASE', ?, ?, 'CHARACTER', ?)`,
        ).bind(ledgerId, child.id, user.id, -character.price, `ซื้อ ${character.name}`, character.id),
        env.DB.prepare(
          `INSERT INTO child_characters
             (id, child_id, character_id, acquisition_type, status)
           VALUES (?, ?, ?, 'PURCHASE', 'OWNED')`,
        ).bind(ownedId, child.id, character.id),
        env.DB.prepare(
          `INSERT INTO purchase_transactions
             (id, child_id, character_id, points_used)
           VALUES (?, ?, ?, ?)`,
        ).bind(purchaseId, child.id, character.id, character.price),
      ]);
    } catch (cause) {
      return dbError(cause);
    }

    const refreshed = await currentChild(env, user.id);
    return json({ ok: true, child: refreshed, purchased: { id: character.id, name: character.name } }, { status: 201 });
  }

  if (pathname === "/api/collection/evolve" && request.method === "POST") {
    const parsed = evolveSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_REQUEST", "Invalid collection item.");

    const targetId = parsed.data.targetCharacterId ?? null;
    const { results: [evolution, anotherOption] } = await env.DB.prepare(
      `SELECT cc.id AS child_character_id,
              cc.character_id AS from_character_id,
              source.name AS from_name,
              ep.to_character_id,
              target.name AS to_name,
              ep.point_cost
       FROM child_characters cc
       JOIN characters source ON source.id = cc.character_id
       JOIN evolution_paths ep ON ep.from_character_id = cc.character_id
       JOIN characters target ON target.id = ep.to_character_id
       WHERE cc.id = ? AND cc.child_id = ? AND cc.status = 'OWNED'
         AND source.is_active = 1 AND target.is_active = 1
         AND (? IS NULL OR ep.to_character_id = ?)
       LIMIT 2`,
    ).bind(parsed.data.childCharacterId, child.id, targetId, targetId).all<{
      child_character_id: string;
      from_character_id: string;
      from_name: string;
      to_character_id: string;
      to_name: string;
      point_cost: number;
    }>();

    if (!evolution) return error(409, "EVOLUTION_NOT_AVAILABLE", "ตัวละครนี้ยังไม่มีเส้นทางวิวัฒนาการ");
    if (anotherOption) return error(409, "EVOLUTION_CHOICE_REQUIRED", "เลือกร่างที่ต้องการวิวัฒนาการก่อน");

    const ledgerId = crypto.randomUUID();
    const nextOwnedId = crypto.randomUUID();
    const evolutionId = crypto.randomUUID();

    try {
      const [created] = await env.DB.batch([
        // Later statements depend on this insert, so concurrent choices cannot spend the same source twice.
        env.DB.prepare(
          `INSERT INTO child_characters
             (id, child_id, character_id, acquisition_type, evolved_from, status, level, xp, nickname, friendship)
           SELECT ?, child_id, ?, 'EVOLUTION', id, 'OWNED', level, xp, nickname, friendship
           FROM child_characters WHERE id = ? AND child_id = ? AND status = 'OWNED'`,
        ).bind(nextOwnedId, evolution.to_character_id, evolution.child_character_id, child.id),
        env.DB.prepare(
          `UPDATE children SET buddy_character_id = ?
           WHERE id = ? AND buddy_character_id = ? AND EXISTS (SELECT 1 FROM child_characters WHERE id = ?)`,
        ).bind(nextOwnedId, child.id, evolution.child_character_id, nextOwnedId),
        env.DB.prepare(
          `INSERT INTO point_transactions
             (id, child_id, created_by, transaction_type, points, reason, reference_type, reference_id)
           SELECT ?, child_id, ?, 'EVOLUTION', ?, ?, 'EVOLUTION', ?
           FROM child_characters WHERE id = ? AND ? > 0`,
        ).bind(
          ledgerId,
          user.id,
          -evolution.point_cost,
          `วิวัฒนาการ ${evolution.from_name} เป็น ${evolution.to_name}`,
          evolutionId,
          nextOwnedId,
          evolution.point_cost,
        ),
        env.DB.prepare(
          `UPDATE child_characters SET status = 'EVOLVED', evolved_at = CURRENT_TIMESTAMP
           WHERE id = ? AND EXISTS (SELECT 1 FROM child_characters WHERE id = ?)`,
        ).bind(evolution.child_character_id, nextOwnedId),
        env.DB.prepare(
          `INSERT INTO evolution_transactions
             (id, child_id, from_child_character_id, to_child_character_id,
              from_character_id, to_character_id, points_used)
           SELECT ?, child_id, ?, id, ?, character_id, ?
           FROM child_characters WHERE id = ?`,
        ).bind(
          evolutionId,
          evolution.child_character_id,
          evolution.from_character_id,
          evolution.point_cost,
          nextOwnedId,
        ),
      ]);
      if (!created.meta.changes) return error(409, "EVOLUTION_NOT_AVAILABLE", "ตัวละครนี้วิวัฒนาการไปแล้ว");
    } catch (cause) {
      return dbError(cause);
    }

    const refreshed = await currentChild(env, user.id);
    return json({
      ok: true,
      child: refreshed,
      evolution: { from: evolution.from_name, to: evolution.to_name, cost: evolution.point_cost },
    }, { status: 201 });
  }

  return null;
}
