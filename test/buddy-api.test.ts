import { beforeEach, describe, expect, it } from "vitest";
import { env, SELF } from "cloudflare:test";

let childCookie = "";
let parentCookie = "";

const req = (path: string, cookie: string, body?: unknown) =>
  SELF.fetch("https://example.test" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      cookie,
      origin: "https://example.test",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM buddy_treats"),
    env.DB.prepare("DELETE FROM evolution_transactions"),
    env.DB.prepare("DELETE FROM child_characters WHERE child_id = 'b-child'"),
    env.DB.prepare("DELETE FROM point_transactions WHERE child_id = 'b-child'"),
    env.DB.prepare("DELETE FROM children WHERE id = 'b-child'"),
    env.DB.prepare("INSERT OR IGNORE INTO families(id,name) VALUES('b-fam','Buddy Fam')"),
    env.DB.prepare("INSERT OR IGNORE INTO users(id,display_name,role) VALUES('b-parent','Parent','PARENT')"),
    env.DB.prepare("INSERT OR IGNORE INTO users(id,display_name,role) VALUES('b-child-u','Buddy Kid','CHILD')"),
    env.DB.prepare("INSERT OR IGNORE INTO family_members(id,family_id,user_id,relation) VALUES('b-fm-p','b-fam','b-parent','FATHER')"),
    env.DB.prepare("INSERT INTO children(id,family_id,user_id,display_name,points_balance) VALUES('b-child','b-fam','b-child-u','Buddy Kid',500)"),
    env.DB.prepare("INSERT OR IGNORE INTO characters(id,external_id,name,slug,type_primary,image_url,price,rarity) VALUES('b-pika','25','Pikachu','b-pika','Electric','',100,'RARE')"),
    env.DB.prepare("INSERT OR IGNORE INTO characters(id,external_id,name,slug,type_primary,image_url,price,rarity) VALUES('b-raichu','26','Raichu','b-raichu','Electric','',0,'EPIC')"),
    env.DB.prepare("INSERT OR IGNORE INTO evolution_paths(id,from_character_id,to_character_id,point_cost) VALUES('b-evo-pika','b-pika','b-raichu',100)"),
    env.DB.prepare("INSERT INTO child_characters(id,child_id,character_id,acquisition_type,status,level,xp,friendship) VALUES('b-owned-pika','b-child','b-pika','GRANT','OWNED',1,0,0)"),
  ]);

  const cId = crypto.randomUUID();
  const pId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,'b-child-u',datetime('now','+1 day'))").bind(cId),
    env.DB.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,'b-parent',datetime('now','+1 day'))").bind(pId),
  ]);
  childCookie = "frg_session=" + cId;
  parentCookie = "frg_session=" + pId;
});

describe("Buddy Partner & Friendship API", () => {
  it("selects buddy, sets nickname, pets once per day, feeds up to 3 treats, and preserves buddy on evolve", async () => {
    // Parent cannot access child buddy routes
    expect((await req("/api/buddy", parentCookie)).status).toBe(403);

    // Initially no buddy selected
    const initial = await (await req("/api/buddy", childCookie)).json<{ buddy: unknown; petted_today: boolean }>();
    expect(initial.buddy).toBeNull();
    expect(initial.petted_today).toBe(false);

    // Select Pikachu as buddy with nickname
    const selected = await (await req("/api/buddy/select", childCookie, {
      childCharacterId: "b-owned-pika",
      nickname: "เจ้าสายฟ้า",
    })).json<{ buddy: { nickname: string; hearts: number; friendship: number } }>();
    expect(selected.buddy).toMatchObject({ nickname: "เจ้าสายฟ้า", hearts: 1, friendship: 0 });

    // Free daily petting works once per day (+8 friendship)
    const pet1 = await req("/api/buddy/pet", childCookie, {});
    expect(pet1.status).toBe(200);
    const petted = await pet1.json<{ buddy: { friendship: number }; petted_today: boolean }>();
    expect(petted.buddy.friendship).toBe(8);
    expect(petted.petted_today).toBe(true);
    expect((await req("/api/buddy/pet", childCookie, {})).status).toBe(409);

    // Feed 3 treats (CAKE +50 friendship, +75 XP -> levels up from Lv.1 to Lv.2!)
    const t1 = await req("/api/buddy/treat", childCookie, { kind: "CAKE" });
    expect(t1.status).toBe(201);
    const afterT1 = await t1.json<{ buddy: { friendship: number; hearts: number; level: number }; points_balance: number; levels_gained: number }>();
    expect(afterT1.buddy.friendship).toBe(58);
    expect(afterT1.buddy.level).toBe(2);
    expect(afterT1.levels_gained).toBe(1);
    expect(afterT1.points_balance).toBe(420);

    // Feed 2 more berries -> crosses 60 friendship (3 hearts!) and hits daily limit 3/3
    expect((await req("/api/buddy/treat", childCookie, { kind: "BERRY" })).status).toBe(201);
    const t3 = await req("/api/buddy/treat", childCookie, { kind: "BERRY" });
    expect(t3.status).toBe(201);
    const afterT3 = await t3.json<{ buddy: { friendship: number; hearts: number; endure_percent: number }; treats_today: number }>();
    expect(afterT3.buddy).toMatchObject({ friendship: 82, hearts: 3, endure_percent: 15 });
    expect(afterT3.treats_today).toBe(3);

    // 4th treat on the same day is blocked (429)
    expect((await req("/api/buddy/treat", childCookie, { kind: "BERRY" })).status).toBe(429);

    // Evolving the buddy preserves nickname, friendship, level, AND buddy_character_id!
    const evoRes = await req("/api/collection/evolve", childCookie, {
      childCharacterId: "b-owned-pika",
      targetCharacterId: "b-raichu",
    });
    expect(evoRes.status).toBe(201);

    const afterEvo = await (await req("/api/buddy", childCookie)).json<{
      buddy: { name: string; nickname: string; friendship: number; hearts: number; level: number };
    }>();
    expect(afterEvo.buddy).toMatchObject({
      name: "Raichu",
      nickname: "เจ้าสายฟ้า",
      friendship: 82,
      hearts: 3,
      level: 2,
    });
  });
});
