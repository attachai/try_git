import { beforeEach, describe, expect, it } from "vitest";
import { env, SELF } from "cloudflare:test";

let parentCookie = "";
let childCookie = "";
let outsiderCookie = "";

const req = (path: string, cookie: string, body?: unknown) =>
  SELF.fetch("https://example.test/api/raid" + path, {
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
    env.DB.prepare("DELETE FROM raid_rooms"),
    env.DB.prepare("DELETE FROM arena_rooms"),
    env.DB.prepare("INSERT OR IGNORE INTO families(id,name) VALUES('raid-fam','Raid Family')"),
    env.DB.prepare("INSERT OR IGNORE INTO families(id,name) VALUES('other-fam','Other Family')"),
    env.DB.prepare("INSERT OR IGNORE INTO users(id,display_name,role) VALUES('raid-parent','คุณพ่อ','PARENT')"),
    env.DB.prepare("INSERT OR IGNORE INTO users(id,display_name,role) VALUES('raid-child-u','น้องต้นกล้า','CHILD')"),
    env.DB.prepare("INSERT OR IGNORE INTO users(id,display_name,role) VALUES('raid-other-u','น้องอื่น','CHILD')"),
    env.DB.prepare("INSERT OR IGNORE INTO family_members(id,family_id,user_id,relation) VALUES('fm-raid-p','raid-fam','raid-parent','FATHER')"),
    env.DB.prepare("INSERT OR IGNORE INTO children(id,family_id,user_id,display_name,points_balance) VALUES('raid-child','raid-fam','raid-child-u','น้องต้นกล้า',100)"),
    env.DB.prepare("INSERT OR IGNORE INTO children(id,family_id,user_id,display_name,points_balance) VALUES('raid-other','other-fam','raid-other-u','น้องอื่น',100)"),
    env.DB.prepare("INSERT OR IGNORE INTO characters(id,external_id,name,slug,type_primary,image_url,price,rarity) VALUES('r-pika','25','Pikachu','r-pika','Electric','',100,'RARE')"),
    env.DB.prepare("INSERT OR IGNORE INTO characters(id,external_id,name,slug,type_primary,image_url,price,rarity) VALUES('r-blast','9','Blastoise','r-blast','Water','',150,'EPIC')"),
    env.DB.prepare("INSERT OR IGNORE INTO characters(id,external_id,name,slug,type_primary,type_secondary,image_url,price,rarity) VALUES('r-char','6','Charizard','r-char','Fire','Flying','',180,'EPIC')"),
    env.DB.prepare("INSERT OR IGNORE INTO child_characters(id,child_id,character_id,acquisition_type,status,level,xp) VALUES('owned-r-pika','raid-child','r-pika','GRANT','OWNED',2,0)"),
  ]);

  const pId = crypto.randomUUID();
  const cId = crypto.randomUUID();
  const oId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,'raid-parent',datetime('now','+1 day'))").bind(pId),
    env.DB.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,'raid-child-u',datetime('now','+1 day'))").bind(cId),
    env.DB.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,'raid-other-u',datetime('now','+1 day'))").bind(oId),
  ]);
  parentCookie = "frg_session=" + pId;
  childCookie = "frg_session=" + cId;
  outsiderCookie = "frg_session=" + oId;
});

describe("Co-op Raid API", () => {
  it("runs a full parent+child raid flow, enforces family scope, and awards points & XP on win", async () => {
    // Child cannot create a raid room
    expect((await req("/rooms", childCookie, { difficulty: "EASY", prize: 80 })).status).toBe(403);

    // Parent creates a raid room with custom family stake & boss
    const createdRes = await req("/rooms", parentCookie, {
      difficulty: "EASY",
      prize: 80,
      stake: "ชนะบอสได้กินไอติม 🍦",
      bossId: "r-char",
      parentTeam: ["r-blast"],
    });
    expect(createdRes.status).toBe(201);
    const created = await createdRes.json<{ room: { code: string; stake: string; status: string } }>();
    expect(created.room.status).toBe("WAITING");
    expect(created.room.stake).toBe("ชนะบอสได้กินไอติม 🍦");

    // Outsider child cannot join
    expect((await req(`/rooms/${created.room.code}/join`, outsiderCookie, {})).status).toBe(404);

    // Family child joins
    const joinedRes = await req(`/rooms/${created.room.code}/join`, childCookie, {});
    expect(joinedRes.status).toBe(200);
    expect((await joinedRes.json<{ room: { status: string } }>()).room.status).toBe("PICKING");

    // Child can view loaners and mix owned + loaner in a 2-monster team
    const loanersRes = await req("/loaners", childCookie);
    expect(loanersRes.status).toBe(200);
    const { loaners } = await loanersRes.json<{ loaners: { pickId: string }[] }>();
    expect(loaners.length).toBeGreaterThan(0);

    const startRes = await req(`/rooms/${created.room.code}/team`, childCookie, {
      picks: ["owned:owned-r-pika", loaners.find((l) => l.pickId !== "loan:r-pika")!.pickId],
    });
    expect(startRes.status).toBe(200);
    const started = await startRes.json<{ room: { status: string; version: number }; state: { turn: string; round: number } }>();
    expect(started.room.status).toBe("BATTLE");
    expect(started.state.turn).toBe("CHILD");

    // Parent cannot act on child's turn
    const wrongTurn = await req(`/rooms/${created.room.code}/action`, parentCookie, { version: started.room.version, action: "ATTACK" });
    expect(wrongTurn.status).toBe(409);

    // Child acts -> Parent acts -> Boss turn resolves automatically
    const afterChild = await (await req(`/rooms/${created.room.code}/action`, childCookie, {
      version: started.room.version,
      action: "ATTACK",
    })).json<{ room: { version: number }; state: { turn: string; round: number } }>();
    expect(afterChild.state.turn).toBe("PARENT");

    // Co-op signal ping works without bumping battle version
    const pingRes = await req(`/rooms/${created.room.code}/emote`, childCookie, { emoji: "⚡ ปิดคอมโบเลย!" });
    expect(pingRes.status).toBe(200);

    const afterParent = await (await req(`/rooms/${created.room.code}/action`, parentCookie, {
      version: afterChild.room.version,
      action: "COVER",
    })).json<{ room: { version: number }; state: { turn: string; round: number; tally: { covers: number } } }>();
    expect(afterParent.state.turn).toBe("CHILD");
    expect(afterParent.state.round).toBe(2);
    expect(afterParent.state.tally.covers).toBe(1);

    // Finish boss cleanly by dropping boss HP to 1 and letting child land finishing blow
    const row = await env.DB.prepare("SELECT state, version FROM raid_rooms WHERE code = ?").bind(created.room.code).first<{ state: string; version: number }>();
    const hacked = JSON.parse(row!.state);
    hacked.boss.hp = 1;
    hacked.boss.shield = 0;
    await env.DB.prepare("UPDATE raid_rooms SET state = ? WHERE code = ?").bind(JSON.stringify(hacked), created.room.code).run();

    const finishRes = await req(`/rooms/${created.room.code}/action`, childCookie, {
      version: row!.version,
      action: "SPECIAL",
    });
    // Ensure energy is enough or use ATTACK (always hits when we set eva=0, or let's check status)
    if (finishRes.status === 409) {
      // If energy < 3, force energy = 3 and retry
      hacked.players.CHILD.energy = 3;
      await env.DB.prepare("UPDATE raid_rooms SET state = ? WHERE code = ?").bind(JSON.stringify(hacked), created.room.code).run();
      const retry = await req(`/rooms/${created.room.code}/action`, childCookie, {
        version: row!.version,
        action: "SPECIAL",
      });
      expect(retry.status).toBe(200);
      const done = await retry.json<{ room: { status: string; winner: string; reward_points: number }; xp_awards: { name: string; gained: number }[] }>();
      expect(done.room.status).toBe("FINISHED");
      expect(done.room.winner).toBe("TEAM");
      expect(done.room.reward_points).toBe(80);
      expect(done.xp_awards).toHaveLength(1);
      expect(done.xp_awards[0].gained).toBe(35);
    } else {
      expect(finishRes.status).toBe(200);
      const done = await finishRes.json<{ room: { status: string; winner: string; reward_points: number }; xp_awards: { name: string; gained: number }[] }>();
      expect(done.room.status).toBe("FINISHED");
      expect(done.room.winner).toBe("TEAM");
      expect(done.room.reward_points).toBe(80);
      expect(done.xp_awards[0].gained).toBe(35);
    }

    // Balance increased by +80
    const childRow = await env.DB.prepare("SELECT points_balance FROM children WHERE id = 'raid-child'").first<{ points_balance: number }>();
    expect(childRow?.points_balance).toBe(180);

    // Rematch flow: child requests -> child CANNOT self-accept -> parent accepts -> new PICKING room ready!
    const reqRematch = await req(`/rooms/${created.room.code}/rematch`, childCookie, { decision: "REQUEST" });
    expect(reqRematch.status).toBe(200);
    expect((await reqRematch.json<{ room: { rematch_status: string } }>()).room.rematch_status).toBe("REQUESTED");

    // Child trying to accept or decline must be rejected (403)
    expect((await req(`/rooms/${created.room.code}/rematch`, childCookie, { decision: "ACCEPT" })).status).toBe(403);
    expect((await req(`/rooms/${created.room.code}/rematch`, childCookie, { decision: "DECLINE" })).status).toBe(403);

    // Parent accepts rematch keeping the same boss -> directly opens a new PICKING room with child already joined!
    const acceptRes = await req(`/rooms/${created.room.code}/rematch`, parentCookie, { decision: "ACCEPT", keepTeam: true });
    expect(acceptRes.status).toBe(201);
    const accepted = await acceptRes.json<{ next: { room: { code: string; status: string; stake: string }; boss: { id: string } } }>();
    expect(accepted.next.room.status).toBe("PICKING");
    expect(accepted.next.room.stake).toBe("ชนะบอสได้กินไอติม 🍦");
    expect(accepted.next.boss.id).toBe("r-char");

    // Old room now points child to rematch_code, and conditional polling returns unchanged when version matches
    const oldRoom = await (await req(`/rooms/${created.room.code}`, childCookie)).json<{ room: { rematch_status: string; rematch_code: string; version: number; emote_seq: number } }>();
    expect(oldRoom.room.rematch_status).toBe("ACCEPTED");
    expect(oldRoom.room.rematch_code).toBe(accepted.next.room.code);
    const unchanged = await (await req(`/rooms/${created.room.code}?v=${oldRoom.room.version}&e=${oldRoom.room.emote_seq}`, childCookie)).json<{ unchanged?: boolean }>();
    expect(unchanged).toEqual({ unchanged: true });
  });

  it("enforces parent approval for Arena duel rematch and supports parent decline", async () => {
    const arenaReq = (path: string, cookie: string, body?: unknown) =>
      SELF.fetch("https://example.test/api/arena" + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          cookie,
          origin: "https://example.test",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });

    const created = await (await arenaReq("/rooms", parentCookie, {
      difficulty: "NORMAL",
      prize: 50,
      autoParent: false,
      mode: "DUEL",
      parentTeam: ["r-blast"],
    })).json<{ room: { code: string } }>();

    await arenaReq(`/rooms/${created.room.code}/join`, childCookie, {});
    await arenaReq(`/rooms/${created.room.code}/team`, childCookie, { childCharacterIds: ["owned-r-pika"] });

    // Mark finished
    await env.DB.prepare("UPDATE arena_rooms SET status = 'FINISHED', winner = 'CHILD' WHERE code = ?").bind(created.room.code).run();

    // Child requests rematch
    const asked = await arenaReq(`/rooms/${created.room.code}/rematch`, childCookie, { decision: "REQUEST" });
    expect(asked.status).toBe(200);
    expect((await asked.json<{ room: { rematch_status: string } }>()).room.rematch_status).toBe("REQUESTED");

    // Child cannot accept
    expect((await arenaReq(`/rooms/${created.room.code}/rematch`, childCookie, { decision: "ACCEPT" })).status).toBe(403);

    // Parent declines -> status becomes DECLINED
    const declined = await arenaReq(`/rooms/${created.room.code}/rematch`, parentCookie, { decision: "DECLINE" });
    expect(declined.status).toBe(200);
    expect((await declined.json<{ room: { rematch_status: string } }>()).room.rematch_status).toBe("DECLINED");
  });
});
