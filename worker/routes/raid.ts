import { z } from "zod";
import type { Env } from "../types";
import { error, json, readJson } from "../lib/http";
import { getSessionUser, type SessionUser } from "../lib/session";
import { getActiveCatalog } from "../lib/catalog-cache";
import { thaiDay } from "./quests";
import { EMOTES, parentLevelFor, rollWeather, THEME_KINDS, THEMES, WEATHER_KINDS, type ThemeKind, type WeatherKind } from "../../shared/arena";
import { addXp, LEVEL_MAX } from "../../shared/battle";
import {
  BUDDY_BATTLE_LOSS_FRIENDSHIP, BUDDY_BATTLE_WIN_FRIENDSHIP, clampFriendship,
  displayBuddyName, friendshipInfo,
} from "../../shared/buddy";
import { gigantamaxFormsFor } from "../../shared/dynamax";
import {
  applyRaidAction, makeRaidBoss, makeRaidTeam, RAID_DIFFICULTY, RAID_PINGS, RAID_TEAM_SIZE,
  RaidError, startRaid, type RaidAction, type RaidDifficulty, type RaidPlayer, type RaidState,
} from "../../shared/raid";
import { TERA_TYPES } from "../../shared/tera";
import { EMOTE_COOLDOWN_MS, EMOTES_KEPT, LOSS_CONSOLATION, REWARDED_ROOMS_PER_DAY, XP_ROOMS_PER_DAY } from "./arena";

const OPEN_STATUSES = "('WAITING','PICKING','BATTLE')";
const RAID_XP_WIN = 35;
const RAID_XP_LOSS = 15;
const LOANER_TYPES = ["Electric", "Water", "Fire", "Grass", "Fighting", "Fairy"] as const;

const createSchema = z.object({
  difficulty: z.enum(["EASY", "NORMAL", "HARD"]),
  theme: z.enum(["VOLCANO", "BEACH", "FOREST", "SNOWPEAK", "SPACE", "STADIUM", "RANDOM"] satisfies (ThemeKind | "RANDOM")[]).optional(),
  prize: z.number().int().min(0).max(200),
  stake: z.string().trim().max(120).optional(),
  bossId: z.string().min(1).optional(),
  parentTeam: z.array(z.string().min(1)).min(1).max(RAID_TEAM_SIZE).optional(),
});

const teamSchema = z.object({
  picks: z.array(z.string().min(1)).min(1).max(RAID_TEAM_SIZE),
});

const raidActionSchema = z.object({
  version: z.number().int().min(0),
  action: z.enum([
    "ATTACK", "SPECIAL", "GUARD", "COVER", "CHEER", "UNITY",
    "SWITCH", "MEGA", "DYNAMAX", "GIGANTAMAX", "TERA", "TERA_BLAST",
  ] satisfies RaidAction[]),
  target: z.number().int().min(0).max(TERA_TYPES.length - 1).optional(),
}).refine(({ action, target }) => action === "TERA" ? target !== undefined : target === undefined || target <= 2);

const ALLOWED_SIGNALS = [...RAID_PINGS, ...EMOTES] as const;
const emoteSchema = z.object({
  emoji: z.string().refine((val) => (ALLOWED_SIGNALS as readonly string[]).includes(val)),
});
const rematchSchema = z.object({
  decision: z.enum(["REQUEST", "ACCEPT", "DECLINE"]),
  keepTeam: z.boolean().optional(),
});

type CharacterInfo = {
  id: string; external_id?: string | null; name: string; image_url: string;
  rarity: string; type_primary: string; type_secondary: string | null;
};
type RaidRoom = {
  id: string; code: string; parent_user_id: string; child_id: string | null;
  difficulty: RaidDifficulty; prize: number; stake: string;
  status: "WAITING" | "PICKING" | "BATTLE" | "FINISHED" | "CANCELLED";
  boss: string; parent_team: string; state: string | null; version: number;
  winner: "TEAM" | "BOSS" | null; reward_points: number; reward_day: string | null;
  xp_day: string | null; xp_awards: string | null;
  emotes: string | null; emote_seq: number; weather: WeatherKind | null; theme: ThemeKind | null;
  rematch_status?: "NONE" | "REQUESTED" | "ACCEPTED" | "DECLINED";
  rematch_code?: string | null;
};
type RaidEmote = { seq: number; side: RaidPlayer; emoji: string; at: number };
type XpAward = { name: string; gained: number; level: number; levels_gained: number };

const rng = () => {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] / 2 ** 32;
};

async function loadRoom(env: Env, code: string) {
  return env.DB.prepare("SELECT * FROM raid_rooms WHERE code = ? ORDER BY created_at DESC LIMIT 1").bind(code).first<RaidRoom>();
}

async function childOf(env: Env, user: SessionUser) {
  return env.DB.prepare("SELECT id, display_name FROM children WHERE user_id = ?").bind(user.id).first<{ id: string; display_name: string }>();
}

async function childCanJoin(env: Env, parentUserId: string, childId: string) {
  return env.DB.prepare(
    `SELECT 1 FROM children c
     JOIN family_members fm ON fm.family_id = c.family_id
     WHERE c.id = ? AND fm.user_id = ? AND fm.relation IN ('FATHER','MOTHER','GUARDIAN')`,
  ).bind(childId, parentUserId).first();
}

async function roleFor(env: Env, user: SessionUser, room: RaidRoom): Promise<RaidPlayer | null> {
  if (user.role === "PARENT") return room.parent_user_id === user.id ? "PARENT" : null;
  const child = await childOf(env, user);
  if (!child) return null;
  if (room.child_id === child.id) return "CHILD";
  if (room.status === "WAITING" && (await childCanJoin(env, room.parent_user_id, child.id))) return "CHILD";
  return null;
}

async function view(env: Env, room: RaidRoom, side: RaidPlayer) {
  const names = await env.DB.prepare(
    `SELECT (SELECT display_name FROM users WHERE id = ?) AS parent_name,
            (SELECT display_name FROM children WHERE id = ?) AS child_name`,
  ).bind(room.parent_user_id, room.child_id).first<{ parent_name: string; child_name: string | null }>();
  const state = room.state ? JSON.parse(room.state) as RaidState : null;
  return {
    room: {
      code: room.code,
      status: room.status,
      difficulty: room.difficulty,
      prize: room.prize,
      stake: room.stake,
      version: room.version,
      winner: room.winner,
      reward_points: room.reward_points,
      parent_name: names?.parent_name ?? "",
      child_name: names?.child_name ?? null,
      my_side: side,
      emote_seq: room.emote_seq,
      weather: room.weather ?? "CLEAR",
      theme: room.theme,
      rematch_status: room.rematch_status ?? "NONE",
      rematch_code: room.rematch_code ?? null,
    },
    boss: JSON.parse(room.boss) as CharacterInfo,
    parent_team: JSON.parse(room.parent_team) as CharacterInfo[],
    state,
    xp_awards: room.xp_awards ? JSON.parse(room.xp_awards) as XpAward[] : null,
    emotes: room.emotes ? JSON.parse(room.emotes) as RaidEmote[] : [],
  };
}

async function selectLoaners(env: Env): Promise<(CharacterInfo & { pickId: string; loan: true })[]> {
  const catalog = await getActiveCatalog(env);
  const eligible = catalog.characters
    .filter((c) => c.rarity === "COMMON" || c.rarity === "RARE")
    .map(({ id, external_id, name, image_url, rarity, type_primary, type_secondary }) => ({
      id, external_id, name, image_url, rarity, type_primary, type_secondary,
    }));
  const picked: (CharacterInfo & { pickId: string; loan: true })[] = [];
  const used = new Set<string>();
  for (const type of LOANER_TYPES) {
    const candidate = eligible.find((c) => c.type_primary === type && !used.has(c.id));
    if (candidate) {
      used.add(candidate.id);
      picked.push({ ...candidate, pickId: "loan:" + candidate.id, loan: true });
    }
  }
  if (picked.length < 2) {
    for (const candidate of eligible) {
      if (used.has(candidate.id)) continue;
      used.add(candidate.id);
      picked.push({ ...candidate, pickId: "loan:" + candidate.id, loan: true });
      if (picked.length >= 4) break;
    }
  }
  return picked;
}

async function reward(env: Env, room: RaidRoom, winner: "TEAM" | "BOSS") {
  if (!room.child_id) return 0;
  const day = thaiDay();
  const arenaCount = await env.DB.prepare(
    "SELECT count(*) AS n FROM arena_rooms WHERE child_id = ? AND reward_day = ? AND reward_points > 0",
  ).bind(room.child_id, day).first<{ n: number }>();
  const raidCount = await env.DB.prepare(
    "SELECT count(*) AS n FROM raid_rooms WHERE child_id = ? AND reward_day = ? AND reward_points > 0",
  ).bind(room.child_id, day).first<{ n: number }>();
  const totalRewarded = (arenaCount?.n ?? 0) + (raidCount?.n ?? 0);
  const points = totalRewarded >= REWARDED_ROOMS_PER_DAY ? 0 : winner === "TEAM" ? room.prize : LOSS_CONSOLATION;
  if (points <= 0) return 0;
  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO point_transactions
           (id, child_id, created_by, transaction_type, points, reason, reference_type, reference_id)
         VALUES (?, ?, ?, 'EARN', ?, ?, 'RAID', ?)`,
      ).bind(
        crypto.randomUUID(),
        room.child_id,
        room.parent_user_id,
        points,
        winner === "TEAM" ? "🐉 ร่วมมือปราบบอสคู่สำเร็จ!" : "🐉 สู้บอสคู่เต็มที่แล้ว!",
        room.id,
      ),
      env.DB.prepare("UPDATE raid_rooms SET reward_points = ?, reward_day = ? WHERE id = ?").bind(points, day, room.id),
    ]);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    if (message.includes("UNIQUE constraint failed")) return 0;
    throw cause;
  }
  return points;
}

async function awardXp(env: Env, room: RaidRoom, state: RaidState) {
  if (!room.child_id || !state.winner) return;
  const day = thaiDay();
  const arenaCount = await env.DB.prepare(
    "SELECT count(*) AS n FROM arena_rooms WHERE child_id = ? AND xp_day = ? AND xp_awards <> '[]'",
  ).bind(room.child_id, day).first<{ n: number }>();
  const raidCount = await env.DB.prepare(
    "SELECT count(*) AS n FROM raid_rooms WHERE child_id = ? AND xp_day = ? AND xp_awards <> '[]'",
  ).bind(room.child_id, day).first<{ n: number }>();
  const claim = await env.DB.prepare("UPDATE raid_rooms SET xp_day = ? WHERE id = ? AND xp_day IS NULL").bind(day, room.id).run();
  if (!claim.meta.changes) return;
  if ((arenaCount?.n ?? 0) + (raidCount?.n ?? 0) >= XP_ROOMS_PER_DAY) {
    await env.DB.prepare("UPDATE raid_rooms SET xp_awards = '[]' WHERE id = ?").bind(room.id).run();
    return;
  }

  const awards: XpAward[] = [];
  const updates: D1PreparedStatement[] = [];
  const gained = state.winner === "TEAM" ? RAID_XP_WIN : RAID_XP_LOSS;
  for (const fighter of state.players.CHILD.fighters) {
    if (!fighter.owned_id) continue;
    const owned = await env.DB.prepare("SELECT level, xp, friendship FROM child_characters WHERE id = ? AND child_id = ?")
      .bind(fighter.owned_id, room.child_id).first<{ level: number; xp: number; friendship: number }>();
    if (!owned) continue;
    const next = addXp(owned.level, owned.xp, gained);
    const nextFriendship = fighter.buddyHearts
      ? clampFriendship(owned.friendship + (state.winner === "TEAM" ? BUDDY_BATTLE_WIN_FRIENDSHIP : BUDDY_BATTLE_LOSS_FRIENDSHIP))
      : owned.friendship;
    updates.push(env.DB.prepare("UPDATE child_characters SET level = ?, xp = ?, friendship = ? WHERE id = ?").bind(next.level, next.xp, nextFriendship, fighter.owned_id));
    awards.push({ name: fighter.name, gained, level: next.level, levels_gained: next.levelsGained });
  }
  if (awards.length > 0) {
    updates.push(env.DB.prepare("UPDATE raid_rooms SET xp_awards = ? WHERE id = ?").bind(JSON.stringify(awards), room.id));
  }
  if (updates.length > 0) await env.DB.batch(updates);
}

async function saveState(env: Env, room: RaidRoom, state: RaidState) {
  const finished = Boolean(state.winner);
  const result = await env.DB.prepare(
    `UPDATE raid_rooms SET state = ?, status = ?, winner = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND version = ?`,
  ).bind(JSON.stringify(state), finished ? "FINISHED" : "BATTLE", state.winner, room.id, room.version).run();
  return result.meta.changes === 1;
}

export async function raidRoutes(request: Request, env: Env, pathname: string) {
  const user = await getSessionUser(request, env);
  if (!user) return error(401, "UNAUTHENTICATED", "Please sign in.");

  if (pathname === "/api/raid/bosses" && request.method === "GET") {
    if (user.role !== "PARENT") return error(403, "FORBIDDEN", "Parent role required.");
    const level = (new URL(request.url).searchParams.get("difficulty") ?? "NORMAL") as RaidDifficulty;
    if (!Object.hasOwn(RAID_DIFFICULTY, level)) return error(400, "INVALID_REQUEST", "Unknown difficulty.");
    const rarities = RAID_DIFFICULTY[level].rarities;
    const catalog = await getActiveCatalog(env);
    const allChars: CharacterInfo[] = catalog.characters.map(({ id, external_id, name, image_url, rarity, type_primary, type_secondary }) => ({
      id, external_id, name, image_url, rarity, type_primary, type_secondary,
    }));
    const preferred = allChars.filter((c) => rarities.includes(c.rarity) || gigantamaxFormsFor(c.external_id).length > 0);
    const pool = preferred.length > 0 ? preferred : allChars;
    // Put Gigantamax-capable and higher rarity bosses first for fun discovery.
    pool.sort((a, b) => {
      const ag = gigantamaxFormsFor(a.external_id).length > 0 ? 1 : 0;
      const bg = gigantamaxFormsFor(b.external_id).length > 0 ? 1 : 0;
      if (ag !== bg) return bg - ag;
      return a.name.localeCompare(b.name);
    });
    return json({ bosses: pool.slice(0, 60) });
  }

  if (pathname === "/api/raid/loaners" && request.method === "GET") {
    if (user.role !== "CHILD") return error(403, "FORBIDDEN", "Child role required.");
    return json({ loaners: await selectLoaners(env) });
  }

  if (pathname === "/api/raid/rooms" && request.method === "POST") {
    if (user.role !== "PARENT") return error(403, "FORBIDDEN", "Parent role required.");
    const parsed = createSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_REQUEST", "ตั้งค่าห้องปราบบอสไม่ถูกต้อง");
    const { difficulty, prize, stake = "", bossId, parentTeam: picks } = parsed.data;
    if (picks && new Set(picks).size !== picks.length) {
      return error(400, "INVALID_TEAM", "เลือกโปเกมอนที่ไม่ซ้ำกัน");
    }

    const catalog = await getActiveCatalog(env);
    const allChars: CharacterInfo[] = catalog.characters.map(({ id, external_id, name, image_url, rarity, type_primary, type_secondary }) => ({
      id, external_id, name, image_url, rarity, type_primary, type_secondary,
    }));
    if (allChars.length === 0) return error(409, "NO_CHARACTERS", "No characters available.");

    let boss: CharacterInfo | undefined;
    if (bossId) {
      boss = allChars.find((c) => c.id === bossId);
      if (!boss) return error(400, "INVALID_BOSS", "ไม่พบบอสที่เลือก");
    } else {
      const spec = RAID_DIFFICULTY[difficulty];
      const gmaxPool = allChars.filter((c) => gigantamaxFormsFor(c.external_id).length > 0);
      const rarityPool = allChars.filter((c) => spec.rarities.includes(c.rarity));
      const pool = difficulty === "HARD" && rarityPool.length > 0
        ? rarityPool
        : gmaxPool.length > 0 && rng() < 0.7 ? gmaxPool : (rarityPool.length > 0 ? rarityPool : allChars);
      boss = pool[Math.floor(rng() * pool.length)] ?? allChars[0];
    }

    let parentTeam: CharacterInfo[];
    if (picks) {
      const chosen = picks.map((id) => allChars.find((c) => c.id === id));
      if (chosen.some((c) => !c)) return error(400, "INVALID_TEAM", "มีโปเกมอนที่ไม่มีในเกม");
      parentTeam = chosen as CharacterInfo[];
    } else {
      const pool = allChars.filter((c) => c.id !== boss!.id && c.rarity !== "LEGENDARY");
      const source = pool.length >= RAID_TEAM_SIZE ? pool : allChars;
      parentTeam = [...source].sort(() => rng() - 0.5).slice(0, RAID_TEAM_SIZE);
    }

    const theme = (!parsed.data.theme || parsed.data.theme === "RANDOM"
      ? THEME_KINDS[Math.floor(rng() * THEME_KINDS.length)]
      : parsed.data.theme) as ThemeKind;
    const weather = theme === "SPACE" ? "CLEAR" : rollWeather(rng, undefined, THEMES[theme].weather);

    for (let attempt = 0; attempt < 12; attempt += 1) {
      const code = String(Math.floor(rng() * 10000)).padStart(4, "0");
      const arenaCollision = await env.DB.prepare(
        `SELECT 1 FROM arena_rooms WHERE code = ? AND status IN ${OPEN_STATUSES} LIMIT 1`,
      ).bind(code).first();
      if (arenaCollision) continue;
      const id = crypto.randomUUID();
      try {
        await env.DB.prepare(
          `INSERT INTO raid_rooms (id, code, parent_user_id, difficulty, prize, stake, status, boss, parent_team, weather, theme)
           VALUES (?, ?, ?, ?, ?, ?, 'WAITING', ?, ?, ?, ?)`,
        ).bind(id, code, user.id, difficulty, prize, stake, JSON.stringify(boss), JSON.stringify(parentTeam), weather, theme).run();
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        if (message.includes("UNIQUE constraint failed")) continue;
        throw cause;
      }
      const room = await loadRoom(env, code);
      return json(await view(env, room!, "PARENT"), { status: 201 });
    }
    return error(503, "NO_CODE", "ลองสร้างห้องใหม่อีกครั้ง");
  }

  if (pathname === "/api/raid/rooms/current" && request.method === "GET") {
    const child = user.role === "CHILD" ? await childOf(env, user) : null;
    const room = user.role === "PARENT"
      ? await env.DB.prepare(`SELECT * FROM raid_rooms WHERE parent_user_id = ? AND status IN ${OPEN_STATUSES} ORDER BY created_at DESC LIMIT 1`).bind(user.id).first<RaidRoom>()
      : child
        ? await env.DB.prepare(`SELECT * FROM raid_rooms WHERE child_id = ? AND status IN ('PICKING','BATTLE') ORDER BY created_at DESC LIMIT 1`).bind(child.id).first<RaidRoom>()
        : null;
    return json(room ? await view(env, room, user.role === "PARENT" ? "PARENT" : "CHILD") : { room: null });
  }

  const match = pathname.match(/^\/api\/raid\/rooms\/(\d{4})(?:\/(join|team|action|cancel|emote|rematch))?$/);
  if (!match) return null;
  const [, code, verb] = match;
  const room = await loadRoom(env, code);
  if (!room) return error(404, "ROOM_NOT_FOUND", "ไม่พบห้องปราบบอสนี้");
  const side = await roleFor(env, user, room);
  if (!side) return error(404, "ROOM_NOT_FOUND", "ไม่พบห้องปราบบอสนี้");

  if (!verb && request.method === "GET") {
    const params = new URL(request.url).searchParams;
    const seenV = params.get("v");
    const seenE = params.get("e");
    if (seenV !== null && seenE !== null && Number(seenV) === room.version && Number(seenE) === room.emote_seq) {
      return json({ unchanged: true });
    }
    return json(await view(env, room, side));
  }
  if (request.method !== "POST") return null;

  if (verb === "cancel") {
    if (side !== "PARENT") return error(403, "FORBIDDEN", "Parent role required.");
    await env.DB.prepare(`UPDATE raid_rooms SET status = 'CANCELLED', version = version + 1 WHERE id = ? AND status IN ${OPEN_STATUSES}`).bind(room.id).run();
    return json({ ok: true });
  }

  if (verb === "emote") {
    if (room.status !== "BATTLE" && room.status !== "FINISHED") return error(409, "NOT_IN_BATTLE", "ยังไม่เริ่มการต่อสู้");
    const parsed = emoteSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_EMOTE", "สัญญาณไม่ถูกต้อง");
    const emotes = room.emotes ? JSON.parse(room.emotes) as RaidEmote[] : [];
    const now = Date.now();
    if (emotes.some((emote) => emote.side === side && now - emote.at < EMOTE_COOLDOWN_MS)) {
      return error(429, "EMOTE_COOLDOWN", "ส่งเร็วไปนิด");
    }
    const next = [...emotes, { seq: room.emote_seq + 1, side, emoji: parsed.data.emoji, at: now }].slice(-EMOTES_KEPT);
    const result = await env.DB.prepare(
      "UPDATE raid_rooms SET emotes = ?, emote_seq = emote_seq + 1 WHERE id = ? AND emote_seq = ?",
    ).bind(JSON.stringify(next), room.id, room.emote_seq).run();
    if (!result.meta.changes) return error(409, "EMOTE_BUSY", "ลองอีกครั้ง");
    return json({ emote_seq: room.emote_seq + 1 });
  }

  if (verb === "join") {
    if (side !== "CHILD") return error(403, "FORBIDDEN", "Child role required.");
    const child = (await childOf(env, user))!;
    if (room.child_id === child.id) return json(await view(env, room, side));
    const result = await env.DB.prepare(
      "UPDATE raid_rooms SET child_id = ?, status = 'PICKING', version = version + 1 WHERE id = ? AND status = 'WAITING'",
    ).bind(child.id, room.id).run();
    if (!result.meta.changes) return error(409, "ROOM_TAKEN", "ห้องนี้มีคนเข้าแล้ว");
    return json(await view(env, (await loadRoom(env, code))!, side));
  }

  if (verb === "team") {
    if (side !== "CHILD" || room.status !== "PICKING") return error(409, "NOT_PICKING", "ตอนนี้เลือกทีมไม่ได้");
    const parsed = teamSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success || new Set(parsed.data.picks).size !== parsed.data.picks.length) {
      return error(400, "INVALID_TEAM", "เลือกได้ 1-2 ตัวที่ไม่ซ้ำกัน");
    }

    const [loaners, childRow] = await Promise.all([
      selectLoaners(env),
      env.DB.prepare("SELECT buddy_character_id FROM children WHERE id = ?").bind(room.child_id).first<{ buddy_character_id: string | null }>(),
    ]);
    const ordered: (CharacterInfo & { owned_id?: string; level: number; buddyHearts?: number })[] = [];
    const seenCharIds = new Set<string>();

    for (const raw of parsed.data.picks) {
      if (raw.startsWith("loan:")) {
        const charId = raw.slice(5);
        const loaner = loaners.find((l) => l.id === charId);
        if (!loaner) return error(400, "INVALID_TEAM", "ตัวช่วยยืมไม่ถูกต้อง");
        if (seenCharIds.has(loaner.id)) return error(400, "INVALID_TEAM", "เลือกตัวที่ไม่ซ้ำกัน");
        seenCharIds.add(loaner.id);
        ordered.push({ ...loaner, level: 1 });
      } else {
        const ownedId = raw.startsWith("owned:") ? raw.slice(6) : raw;
        const row = await env.DB.prepare(
          `SELECT cc.id AS owned_id, cc.level, cc.nickname, cc.friendship, c.id, c.external_id, c.name, c.image_url, c.rarity, c.type_primary, c.type_secondary
           FROM child_characters cc JOIN characters c ON c.id = cc.character_id
           WHERE cc.child_id = ? AND cc.status = 'OWNED' AND cc.id = ?`,
        ).bind(room.child_id, ownedId).first<CharacterInfo & { owned_id: string; level: number; nickname: string | null; friendship: number }>();
        if (!row) return error(400, "INVALID_TEAM", "เลือกได้เฉพาะตัวใน Collection หรือตัวช่วยยืม");
        if (seenCharIds.has(row.id)) return error(400, "INVALID_TEAM", "เลือกตัวที่ไม่ซ้ำกัน");
        seenCharIds.add(row.id);
        const isBuddy = childRow?.buddy_character_id === row.owned_id;
        ordered.push({
          ...row,
          name: displayBuddyName(row.name, row.nickname),
          ...(isBuddy ? { buddyHearts: friendshipInfo(row.friendship).hearts } : {}),
        });
      }
    }

    const level = Math.min(LEVEL_MAX, parentLevelFor(ordered.map((m) => m.level)));
    const parentTeamInfo = (JSON.parse(room.parent_team) as CharacterInfo[]).map((m) => ({ ...m, level }));
    const bossInfo = JSON.parse(room.boss) as CharacterInfo;
    const weather = room.weather && (WEATHER_KINDS as string[]).includes(room.weather) ? room.weather : "CLEAR";
    const theme = room.theme && (THEME_KINDS as string[]).includes(room.theme) ? room.theme : undefined;

    const state = startRaid(
      makeRaidTeam(ordered),
      makeRaidTeam(parentTeamInfo),
      makeRaidBoss(bossInfo, room.difficulty, level),
      room.difficulty,
      weather,
      theme,
      rng,
    );
    if (!(await saveState(env, room, state))) return error(409, "STALE", "มีการเปลี่ยนแปลง ลองใหม่อีกครั้ง");
    return json(await view(env, (await loadRoom(env, code))!, side));
  }

  if (verb === "action") {
    if (room.status !== "BATTLE" || !room.state) return error(409, "NOT_IN_BATTLE", "ยังไม่เริ่มการต่อสู้");
    const parsed = raidActionSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_REQUEST", "คำสั่งไม่ถูกต้อง");
    if (parsed.data.version !== room.version) return error(409, "STALE", "มีการเปลี่ยนแปลง ลองใหม่อีกครั้ง");

    let state: RaidState;
    try {
      state = applyRaidAction(JSON.parse(room.state) as RaidState, side, parsed.data.action, rng, parsed.data.target);
    } catch (cause) {
      if (cause instanceof RaidError) return error(409, "INVALID_ACTION", cause.message);
      throw cause;
    }

    if (!(await saveState(env, room, state))) return error(409, "STALE", "มีการเปลี่ยนแปลง ลองใหม่อีกครั้ง");
    if (state.winner) {
      await reward(env, room, state.winner);
      await awardXp(env, room, state);
    }
    return json(await view(env, (await loadRoom(env, code))!, side));
  }

  if (verb === "rematch") {
    if (room.status !== "FINISHED" || !room.child_id) return error(409, "NOT_FINISHED", "รอให้จบการต่อสู้ก่อนจึงจะขอแก้มือได้");
    const parsed = rematchSchema.safeParse(await readJson<unknown>(request));
    if (!parsed.success) return error(400, "INVALID_REQUEST", "คำสั่งแก้มือไม่ถูกต้อง");
    const { decision, keepTeam } = parsed.data;
    const currentStatus = room.rematch_status ?? "NONE";

    if (decision === "REQUEST") {
      if (side !== "CHILD") return error(403, "FORBIDDEN", "เฉพาะฝั่งลูกที่ส่งคำขอแก้มือได้");
      if (currentStatus === "REQUESTED") return json(await view(env, room, side));
      if (currentStatus !== "NONE") return error(409, "REMATCH_CLOSED", "ห้องนี้จัดการคำขอแก้มือไปแล้ว");
      await env.DB.prepare(
        "UPDATE raid_rooms SET rematch_status = 'REQUESTED', version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND rematch_status = 'NONE'",
      ).bind(room.id).run();
      return json(await view(env, (await loadRoom(env, code))!, side));
    }

    if (side !== "PARENT") return error(403, "FORBIDDEN", "เฉพาะผู้ปกครองเท่านั้นที่กดยอมรับหรือปฏิเสธแก้มือได้");

    if (decision === "DECLINE") {
      if (currentStatus === "ACCEPTED") return error(409, "REMATCH_CLOSED", "เริ่มห้องแก้มือไปแล้ว");
      await env.DB.prepare(
        "UPDATE raid_rooms SET rematch_status = 'DECLINED', version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND rematch_status IN ('NONE','REQUESTED')",
      ).bind(room.id).run();
      return json(await view(env, (await loadRoom(env, code))!, side));
    }

    if (currentStatus === "ACCEPTED" && room.rematch_code) {
      const existing = await loadRoom(env, room.rematch_code);
      if (existing) return json({ next: await view(env, existing, "PARENT") });
    }
    const claim = await env.DB.prepare(
      "UPDATE raid_rooms SET rematch_status = 'ACCEPTED', version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'FINISHED' AND rematch_status IN ('NONE','REQUESTED')",
    ).bind(room.id).run();
    if (!claim.meta.changes) return error(409, "REMATCH_CLOSED", "คำขอแก้มือถูกจัดการไปแล้ว");

    let nextBoss = JSON.parse(room.boss) as CharacterInfo;
    let nextParentTeam = JSON.parse(room.parent_team) as CharacterInfo[];

    if (!keepTeam) {
      const catalog = await getActiveCatalog(env);
      const allChars: CharacterInfo[] = catalog.characters.map(({ id, external_id, name, image_url, rarity, type_primary, type_secondary }) => ({
        id, external_id, name, image_url, rarity, type_primary, type_secondary,
      }));
      if (allChars.length > 0) {
        const spec = RAID_DIFFICULTY[room.difficulty];
        const gmaxPool = allChars.filter((c) => gigantamaxFormsFor(c.external_id).length > 0 && c.id !== nextBoss.id);
        const rarityPool = allChars.filter((c) => spec.rarities.includes(c.rarity) && c.id !== nextBoss.id);
        const pool = room.difficulty === "HARD" && rarityPool.length > 0
          ? rarityPool
          : gmaxPool.length > 0 && rng() < 0.7 ? gmaxPool : (rarityPool.length > 0 ? rarityPool : allChars);
        nextBoss = pool[Math.floor(rng() * pool.length)] ?? nextBoss;
        const teamPool = allChars.filter((c) => c.id !== nextBoss.id && c.rarity !== "LEGENDARY");
        const src = teamPool.length >= RAID_TEAM_SIZE ? teamPool : allChars;
        nextParentTeam = [...src].sort(() => rng() - 0.5).slice(0, RAID_TEAM_SIZE);
      }
    }

    const theme = (room.theme ?? THEME_KINDS[Math.floor(rng() * THEME_KINDS.length)]) as ThemeKind;
    const weather = theme === "SPACE" ? "CLEAR" : rollWeather(rng, undefined, THEMES[theme].weather);

    for (let attempt = 0; attempt < 12; attempt += 1) {
      const newCode = String(Math.floor(rng() * 10000)).padStart(4, "0");
      const arenaCollision = await env.DB.prepare(
        `SELECT 1 FROM arena_rooms WHERE code = ? AND status IN ${OPEN_STATUSES} LIMIT 1`,
      ).bind(newCode).first();
      if (arenaCollision) continue;
      const newId = crypto.randomUUID();
      try {
        await env.DB.prepare(
          `INSERT INTO raid_rooms
             (id, code, parent_user_id, child_id, difficulty, prize, stake, status, boss, parent_team, weather, theme)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'PICKING', ?, ?, ?, ?)`,
        ).bind(
          newId, newCode, room.parent_user_id, room.child_id, room.difficulty, room.prize, room.stake,
          JSON.stringify(nextBoss), JSON.stringify(nextParentTeam), weather, theme,
        ).run();
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        if (message.includes("UNIQUE constraint failed")) continue;
        throw cause;
      }
      await env.DB.prepare(
        "UPDATE raid_rooms SET rematch_code = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      ).bind(newCode, room.id).run();
      const created = await loadRoom(env, newCode);
      return json({ next: await view(env, created!, "PARENT") }, { status: 201 });
    }
    await env.DB.prepare("UPDATE raid_rooms SET rematch_status = ? WHERE id = ?").bind(currentStatus, room.id).run();
    return error(503, "NO_CODE", "สร้างห้องแก้มือไม่สำเร็จ ลองอีกครั้ง");
  }

  return null;
}
