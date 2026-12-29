import { z } from "zod";
import type { Env } from "../types";
import { error, json, readJson } from "../lib/http";
import { getSessionUser } from "../lib/session";
import { getActiveCatalog } from "../lib/catalog-cache";
import { thaiDay } from "./quests";
import { addXp } from "../../shared/battle";
import {
  BUDDY_DAILY_TREAT_LIMIT, BUDDY_NICKNAME_MAX, BUDDY_PET_FRIENDSHIP, BUDDY_TREATS,
  clampFriendship, friendshipInfo, TREAT_KINDS, type TreatKind,
} from "../../shared/buddy";

const selectSchema = z.object({
  childCharacterId: z.string().min(1),
  nickname: z.string().trim().max(BUDDY_NICKNAME_MAX).nullable().optional(),
});

const nicknameSchema = z.object({
  childCharacterId: z.string().min(1),
  nickname: z.string().trim().max(BUDDY_NICKNAME_MAX).nullable(),
});

const treatSchema = z.object({
  kind: z.enum(TREAT_KINDS as [TreatKind, ...TreatKind[]]),
});

type ChildRow = {
  id: string;
  display_name: string;
  points_balance: number;
  buddy_character_id: string | null;
  buddy_pet_day: string | null;
};

type OwnedBuddyRow = {
  id: string;
  character_id: string;
  level: number;
  xp: number;
  nickname: string | null;
  friendship: number;
};

async function loadChild(env: Env, userId: string) {
  return env.DB.prepare(
    "SELECT id, display_name, points_balance, buddy_character_id, buddy_pet_day FROM children WHERE user_id = ?",
  ).bind(userId).first<ChildRow>();
}

async function buddyView(env: Env, child: ChildRow) {
  const day = thaiDay();
  const [catalog, owned, treatCount] = await Promise.all([
    getActiveCatalog(env),
    child.buddy_character_id
      ? env.DB.prepare(
          `SELECT id, character_id, level, xp, nickname, friendship
           FROM child_characters
           WHERE id = ? AND child_id = ? AND status = 'OWNED'`,
        ).bind(child.buddy_character_id, child.id).first<OwnedBuddyRow>()
      : Promise.resolve(null),
    env.DB.prepare("SELECT count(*) AS n FROM buddy_treats WHERE child_id = ? AND day = ?")
      .bind(child.id, day).first<{ n: number }>(),
  ]);

  const char = owned ? catalog.byId.get(owned.character_id) ?? null : null;
  const info = owned ? friendshipInfo(owned.friendship) : null;

  return {
    day,
    points_balance: child.points_balance,
    petted_today: child.buddy_pet_day === day,
    treats_today: treatCount?.n ?? 0,
    treats_limit: BUDDY_DAILY_TREAT_LIMIT,
    buddy: owned && char && info ? {
      child_character_id: owned.id,
      character_id: char.id,
      external_id: char.external_id,
      name: char.name,
      nickname: owned.nickname,
      image_url: char.image_url,
      rarity: char.rarity,
      type_primary: char.type_primary,
      type_secondary: char.type_secondary,
      level: owned.level,
      xp: owned.xp,
      friendship: info.friendship,
      hearts: info.hearts,
      title: info.title,
      endure_percent: info.endurePercent,
      next_threshold: info.nextThreshold,
      progress: info.progress,
    } : null,
  };
}

export async function buddyRoutes(request: Request, env: Env, pathname: string) {
  const user = await getSessionUser(request, env);
  if (!user) return error(401, "UNAUTHENTICATED", "Please sign in.");
  if (user.role !== "CHILD") return error(403, "FORBIDDEN", "Child role required.");

  const child = await loadChild(env, user.id);
  if (!child) return error(404, "CHILD_NOT_FOUND", "Child profile not found.");

  if (pathname === "/api/buddy" && request.method === "GET") {
    return json(await buddyView(env, child));
  }

  if (pathname === "/api/buddy/select" && request.method === "POST") {
    const parsed = selectSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_REQUEST", "เลือกคู่หูไม่ถูกต้อง");

    const owned = await env.DB.prepare(
      "SELECT id FROM child_characters WHERE id = ? AND child_id = ? AND status = 'OWNED'",
    ).bind(parsed.data.childCharacterId, child.id).first<{ id: string }>();
    if (!owned) return error(404, "CHARACTER_NOT_FOUND", "ไม่พบโปเกมอนตัวนี้ใน Collection ของคุณ");

    const statements: D1PreparedStatement[] = [
      env.DB.prepare("UPDATE children SET buddy_character_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(owned.id, child.id),
    ];
    if (parsed.data.nickname !== undefined) {
      const clean = parsed.data.nickname ? parsed.data.nickname.trim() || null : null;
      statements.push(
        env.DB.prepare("UPDATE child_characters SET nickname = ? WHERE id = ? AND child_id = ?")
          .bind(clean, owned.id, child.id),
      );
    }
    await env.DB.batch(statements);
    return json(await buddyView(env, (await loadChild(env, user.id))!));
  }

  if (pathname === "/api/buddy/nickname" && request.method === "POST") {
    const parsed = nicknameSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_REQUEST", "ชื่อเล่นยาวได้ไม่เกิน 24 ตัวอักษร");
    const clean = parsed.data.nickname ? parsed.data.nickname.trim() || null : null;
    const res = await env.DB.prepare(
      "UPDATE child_characters SET nickname = ? WHERE id = ? AND child_id = ? AND status = 'OWNED'",
    ).bind(clean, parsed.data.childCharacterId, child.id).run();
    if (!res.meta.changes) return error(404, "CHARACTER_NOT_FOUND", "ไม่พบโปเกมอนตัวนี้ใน Collection ของคุณ");
    return json(await buddyView(env, (await loadChild(env, user.id))!));
  }

  if (pathname === "/api/buddy/pet" && request.method === "POST") {
    if (!child.buddy_character_id) return error(409, "NO_BUDDY", "เลือกคู่หูตัวโปรดก่อนนะ");
    const owned = await env.DB.prepare(
      "SELECT id, friendship FROM child_characters WHERE id = ? AND child_id = ? AND status = 'OWNED'",
    ).bind(child.buddy_character_id, child.id).first<{ id: string; friendship: number }>();
    if (!owned) return error(409, "NO_BUDDY", "เลือกคู่หูตัวโปรดก่อนนะ");

    const day = thaiDay();
    const claimed = await env.DB.prepare(
      "UPDATE children SET buddy_pet_day = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND (buddy_pet_day IS NULL OR buddy_pet_day <> ?)",
    ).bind(day, child.id, day).run();
    if (!claimed.meta.changes) return error(409, "ALREADY_PETTED", "วันนี้ลูบหัวคู่หูไปแล้ว พรุ่งนี้มาลูบใหม่นะ ❤️");

    const nextFriendship = clampFriendship(owned.friendship + BUDDY_PET_FRIENDSHIP);
    await env.DB.prepare("UPDATE child_characters SET friendship = ? WHERE id = ?")
      .bind(nextFriendship, owned.id).run();

    const refreshed = (await loadChild(env, user.id))!;
    return json({
      ...(await buddyView(env, refreshed)),
      gained_friendship: BUDDY_PET_FRIENDSHIP,
      reaction: "ดีใจจังเลย! ขอบคุณที่ลูบหัวนะ ❤️",
    });
  }

  if (pathname === "/api/buddy/treat" && request.method === "POST") {
    if (!child.buddy_character_id) return error(409, "NO_BUDDY", "เลือกคู่หูตัวโปรดก่อนนะ");
    const parsed = treatSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_REQUEST", "เลือกขนมไม่ถูกต้อง");
    const treat = BUDDY_TREATS[parsed.data.kind];

    const owned = await env.DB.prepare(
      "SELECT id, level, xp, friendship FROM child_characters WHERE id = ? AND child_id = ? AND status = 'OWNED'",
    ).bind(child.buddy_character_id, child.id).first<{ id: string; level: number; xp: number; friendship: number }>();
    if (!owned) return error(409, "NO_BUDDY", "เลือกคู่หูตัวโปรดก่อนนะ");

    const day = thaiDay();
    const used = await env.DB.prepare("SELECT count(*) AS n FROM buddy_treats WHERE child_id = ? AND day = ?")
      .bind(child.id, day).first<{ n: number }>();
    if ((used?.n ?? 0) >= BUDDY_DAILY_TREAT_LIMIT) {
      return error(429, "DAILY_LIMIT", `วันนี้ป้อนขนมครบ ${BUDDY_DAILY_TREAT_LIMIT} ครั้งแล้ว คู่หูอิ่มแล้วนะ 😋`);
    }
    if (child.points_balance < treat.price) {
      return error(409, "INSUFFICIENT_POINTS", "คะแนนสะสมไม่พอซื้อขนมนี้");
    }

    const treatId = crypto.randomUUID();
    const nextFriendship = clampFriendship(owned.friendship + treat.friendship);
    const xpResult = addXp(owned.level, owned.xp, treat.xp);
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO point_transactions
             (id, child_id, created_by, transaction_type, points, reason, reference_type, reference_id)
           VALUES (?, ?, ?, 'PURCHASE', ?, ?, 'BUDDY_TREAT', ?)`,
        ).bind(crypto.randomUUID(), child.id, user.id, -treat.price, `${treat.icon} ป้อน${treat.label}ให้คู่หู`, treatId),
        env.DB.prepare(
          `INSERT INTO buddy_treats (id, child_id, child_character_id, treat_kind, points_used, day)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(treatId, child.id, owned.id, parsed.data.kind, treat.price, day),
        env.DB.prepare(
          "UPDATE child_characters SET friendship = ?, level = ?, xp = ? WHERE id = ?",
        ).bind(nextFriendship, xpResult.level, xpResult.xp, owned.id),
      ]);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      if (message.includes("INSUFFICIENT_POINTS")) return error(409, "INSUFFICIENT_POINTS", "คะแนนสะสมไม่พอซื้อขนมนี้");
      throw cause;
    }

    const refreshed = (await loadChild(env, user.id))!;
    return json({
      ...(await buddyView(env, refreshed)),
      gained_friendship: treat.friendship,
      gained_xp: treat.xp,
      levels_gained: xpResult.levelsGained,
      reaction: treat.reaction,
    }, { status: 201 });
  }

  return null;
}
