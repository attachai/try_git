import { FormEvent, useEffect, useMemo, useState } from "react";
import { computeStats } from "../../../shared/battle";
import { TYPE_INFO } from "../../../shared/types";
import { api } from "../../lib/api";
import { TypeBadges } from "../TypeBadge";
import { THEME_KINDS, THEMES, type ThemeKind } from "../../../shared/arena";
import { TOURNAMENT_STAGES } from "../../../shared/progression";
import { gigantamaxFormsFor } from "../../../shared/dynamax";
import { RAID_DIFFICULTY, RAID_STAKES, RAID_TEAM_SIZE } from "../../../shared/raid";
import ArenaHistory from "./ArenaHistory";
import ArenaProfile from "./ArenaProfile";
import BattleView from "./BattleView";
import ArenaBlockPicker from "./ArenaBlockPicker";
import RaidView from "./RaidView";
import { useRaidRoom, type RaidViewData } from "./useRaidRoom";
import { DIFFICULTY_LABEL, useRoom, type ArenaCharacter, type RoomView } from "./useRoom";

type Difficulty = keyof typeof DIFFICULTY_LABEL;
const DIFFICULTY_HINT: Record<Difficulty, string> = {
  EASY: "ตัว COMMON/RARE พลัง ×0.85",
  NORMAL: "ไม่มีตัวตำนาน พลังปกติ",
  HARD: "สุ่มได้ทุกตัว พลัง ×1.1",
};
const TOURNAMENT_HINT: Record<Difficulty, string> = {
  EASY: "ศัตรูเบาลง ไม่มีตัวตำนาน · เหมาะกับมือใหม่",
  NORMAL: "ศัตรูเก่งขึ้นทุกรอบ · รอบชิงอาจเจอตัวตำนาน",
  HARD: "เจอตัว EPIC ตั้งแต่รอบแรก · รอบรองและรอบชิงเจอตัวตำนานได้",
};

type Props = { kids: { id: string; display_name: string }[] };
const TEAM_MAX = 3;
const RARITY_ORDER = ["COMMON", "RARE", "EPIC", "LEGENDARY"];

export default function ArenaParent({ kids }: Props) {
  const { view, setView } = useRoom(null);
  const { view: raidView, setView: setRaidView } = useRaidRoom(null);
  const [loaded, setLoaded] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>("NORMAL");
  const [prize, setPrize] = useState(50);
  const [autoParent, setAutoParent] = useState(false);
  const [theme, setTheme] = useState<ThemeKind | "RANDOM">("RANDOM");
  const [mode, setMode] = useState<"DUEL" | "TOURNAMENT" | "RAID">("DUEL");
  const [teamMode, setTeamMode] = useState<"AUTO" | "PICK">("AUTO");
  const [bossMode, setBossMode] = useState<"AUTO" | "PICK">("AUTO");
  const [bossCatalog, setBossCatalog] = useState<ArenaCharacter[]>([]);
  const [bossId, setBossId] = useState("");
  const [stake, setStake] = useState("");
  const [catalog, setCatalog] = useState<ArenaCharacter[]>([]);
  const [picks, setPicks] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [blocks, setBlocks] = useState<ArenaCharacter[]>([]);
  const [showBlockPicker, setShowBlockPicker] = useState(false);
  const [blockEdits, setBlockEdits] = useState<ArenaCharacter[] | null>(null);
  const picking = (mode === "DUEL" || mode === "RAID") && teamMode === "PICK";
  const maxPicks = mode === "RAID" ? RAID_TEAM_SIZE : TEAM_MAX;

  // The allowed monsters depend on the difficulty; drop picks that no longer fit.
  useEffect(() => {
    if (!picking) return;
    const query = mode === "RAID" ? "HARD" : difficulty;
    api<{ characters: ArenaCharacter[] }>("/api/arena/characters?difficulty=" + query)
      .then((data) => {
        setCatalog(data.characters);
        setPicks((current) => current.filter((id) => data.characters.some((monster) => monster.id === id)).slice(0, maxPicks));
      })
      .catch(() => undefined);
  }, [picking, difficulty, mode, maxPicks]);

  useEffect(() => {
    if (mode !== "RAID" || bossMode !== "PICK") return;
    api<{ bosses: ArenaCharacter[] }>("/api/raid/bosses?difficulty=" + difficulty)
      .then((data) => {
        setBossCatalog(data.bosses);
        setBossId((cur) => (data.bosses.some((b) => b.id === cur) ? cur : data.bosses[0]?.id ?? ""));
      })
      .catch(() => undefined);
  }, [mode, bossMode, difficulty]);

  useEffect(() => {
    if (picks.length > maxPicks) setPicks((current) => current.slice(0, maxPicks));
  }, [maxPicks]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return catalog
      .filter((monster) => (!term || monster.name.toLowerCase().includes(term)) && (!typeFilter || monster.type_primary === typeFilter || monster.type_secondary === typeFilter))
      .sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity));
  }, [catalog, search, typeFilter]);
  const types = useMemo(() => [...new Set(catalog.map((monster) => monster.type_primary))].sort(), [catalog]);

  function togglePick(id: string) {
    setPicks((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : current.length < maxPicks ? [...current, id] : current);
  }
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [historyChildId, setHistoryChildId] = useState("");

  useEffect(() => {
    Promise.all([
      api<RoomView | { room: null }>("/api/arena/rooms/current").catch(() => ({ room: null })),
      api<RaidViewData | { room: null }>("/api/raid/rooms/current").catch(() => ({ room: null })),
    ])
      .then(([arenaCur, raidCur]) => {
        if (raidCur.room) setRaidView(raidCur as RaidViewData);
        else if (arenaCur.room) setView(arenaCur as RoomView);
      })
      .finally(() => setLoaded(true));
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    try {
      setBusy(true);
      setMessage("");
      if (mode === "RAID") {
        setRaidView(await api<RaidViewData>("/api/raid/rooms", {
          method: "POST",
          body: JSON.stringify({
            difficulty,
            prize,
            theme,
            stake: stake.trim(),
            ...(bossMode === "PICK" && bossId ? { bossId } : {}),
            ...(picking ? { parentTeam: picks } : {}),
          }),
        }));
      } else {
        setView(await api<RoomView>("/api/arena/rooms", {
          method: "POST",
          body: JSON.stringify({
            difficulty, prize, autoParent, theme, mode,
            ...(picking ? { parentTeam: picks } : {}),
            ...(mode === "DUEL" ? { blockedCharacterIds: blocks.map((monster) => monster.id) } : {}),
          }),
        }));
        setBlocks([]);
        setShowBlockPicker(false);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "สร้างห้องไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function cancelRaid() {
    if (!raidView || !window.confirm("ปิดห้องปราบบอส " + raidView.room.code + "?")) return;
    await api("/api/raid/rooms/" + raidView.room.code + "/cancel", { method: "POST", body: "{}" }).catch(() => undefined);
    setRaidView(null);
  }

  async function saveBlocks() {
    if (!view || !blockEdits || busy) return;
    try {
      setBusy(true);
      setMessage("");
      setView(await api<RoomView>("/api/arena/rooms/" + view.room.code + "/blocks", {
        method: "POST",
        body: JSON.stringify({ version: view.room.version, blockedCharacterIds: blockEdits.map((monster) => monster.id) }),
      }));
      setBlockEdits(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "บันทึกรายการบล็อกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!view || !window.confirm("ปิดห้อง " + view.room.code + "?")) return;
    await api("/api/arena/rooms/" + view.room.code + "/cancel", { method: "POST", body: "{}" }).catch(() => undefined);
    setBlockEdits(null);
    setView(null);
  }

  if (!loaded) return null;

  const historyKid = kids.find((kid) => kid.id === historyChildId) ?? kids[0];
  const historyPanel = historyKid && (
    <>
      {kids.length > 1 && (
        <label className="child-picker">
          ดูประวัติของ
          <select value={historyKid.id} onChange={(e) => setHistoryChildId(e.target.value)}>
            {kids.map((kid) => <option key={kid.id} value={kid.id}>{kid.display_name}</option>)}
          </select>
        </label>
      )}
      <ArenaProfile childId={historyKid.id} childName={historyKid.display_name} refreshKey={view?.room.version} />
      <ArenaHistory childId={historyKid.id} childName={historyKid.display_name} refreshKey={view?.room.version} />
    </>
  );

  if (raidView && raidView.room.status !== "CANCELLED") {
    if (raidView.room.status === "WAITING" || raidView.room.status === "PICKING") {
      const gmax = gigantamaxFormsFor(raidView.boss.external_id)[0];
      return (
        <section className="panel arena-lobby raid-lobby">
          <div className="section-heading">
            <h2>🤝 ห้องปราบบอสคู่</h2>
            <span>{RAID_DIFFICULTY[raidView.room.difficulty].stars} {RAID_DIFFICULTY[raidView.room.difficulty].label} · ชนะได้ ⭐ {raidView.room.prize}</span>
          </div>
          {raidView.room.stake && <p className="raid-stake-banner"><strong>🎁 ข้อตกลงพิเศษ:</strong> {raidView.room.stake}</p>}
          {raidView.room.theme && <p className="arena-status">{THEMES[raidView.room.theme].icon} {THEMES[raidView.room.theme].label}</p>}
          <p className="muted">ให้ลูกกด "⚔️ Arena" แล้วใส่รหัส 4 หลักนี้ได้เลย</p>
          <div className="arena-code" aria-label={"รหัสห้อง " + raidView.room.code.split("").join(" ")}>{raidView.room.code}</div>
          <p className="arena-status">
            {raidView.room.status === "WAITING" ? "⏳ รอลูกเข้าห้องมาร่วมทีม..." : `🤔 ${raidView.room.child_name} กำลังเลือกทีมจับคู่กับคุณ...`}
          </p>
          <p className="arena-label">🐉 บอสยักษ์ที่จะสู้ด้วยกัน</p>
          <div className="arena-team-preview raid-boss-preview">
            <div>
              <img src={gmax?.image_url ?? raidView.boss.image_url} alt={gmax?.name ?? raidView.boss.name} />
              <strong>{gmax?.name ?? ("บอสยักษ์ " + raidView.boss.name)}</strong>
              <TypeBadges primary={raidView.boss.type_primary} secondary={raidView.boss.type_secondary} />
            </div>
          </div>
          <p className="arena-label">🧑 ทีมของคุณ (2 ตัวช่วยลูก)</p>
          <div className="arena-team-preview">
            {raidView.parent_team.map((monster) => (
              <div key={monster.id}>
                <img src={monster.image_url} alt={monster.name} />
                <strong>{monster.name}</strong>
                <TypeBadges primary={monster.type_primary} secondary={monster.type_secondary} iconOnly />
              </div>
            ))}
          </div>
          <button className="link-button login-alt" onClick={cancelRaid}>ปิดห้อง</button>
        </section>
      );
    }
    return (
      <>
        <RaidView key={raidView.room.code} view={raidView} onView={setRaidView} />
        {raidView.room.status === "FINISHED" && (
          <>
            <button className="submit-button earn arena-again" onClick={() => setRaidView(null)}>สร้างห้องใหม่</button>
            {historyPanel}
          </>
        )}
      </>
    );
  }

  if (!view || view.room.status === "CANCELLED") {
    return (
      <>
      <section className="panel">
        <div className="section-heading"><h2>⚔️ สร้างห้อง Arena</h2><span>ดวลกัน หรือร่วมมือปราบบอส</span></div>
        <form className="point-form" onSubmit={create}>
          <div className="segmented arena-mode arena-mode-3">
            <button type="button" className={mode === "DUEL" ? "active" : ""} onClick={() => setMode("DUEL")}>⚔️ ดวล 1 รอบ</button>
            <button type="button" className={mode === "TOURNAMENT" ? "active" : ""} onClick={() => setMode("TOURNAMENT")}>🏟️ ทัวร์นาเมนต์</button>
            <button type="button" className={mode === "RAID" ? "active" : ""} onClick={() => setMode("RAID")}>🤝 ปราบบอสคู่</button>
          </div>
          {mode === "TOURNAMENT" && (
            <div className="arena-tournament-note">
              <strong>🏟️ สู้ 3 รอบติด กับทีมที่ระบบเล่น</strong>
              <small>{TOURNAMENT_STAGES.map((stage) => stage.icon + " " + stage.label).join(" → ")}</small>
              <small>ทีมลูกสู้ต่อเนื่อง ฟื้น HP 60% ระหว่างรอบ · ศัตรูเก่งขึ้นทุกรอบ</small>
            </div>
          )}
          {mode === "RAID" && (
            <div className="arena-tournament-note raid-mode-note">
              <strong>🤝 พ่อแม่ + ลูก แท็กทีมปราบบอสยักษ์!</strong>
              <small>คนละ 2 ตัว · ช่วยกันชงคอมโบตีเกราะบอสแตก · กระโดดปกป้องคู่หู · ปล่อยท่าประสานพลังคู่ 💥</small>
            </div>
          )}
          <div>
            <p className="arena-label">ความยาก</p>
            <div className="segmented arena-difficulty">
              {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((key) => (
                <button type="button" key={key} className={difficulty === key ? "active" : ""} onClick={() => setDifficulty(key)}>
                  {mode === "RAID" ? `${RAID_DIFFICULTY[key].stars} ${RAID_DIFFICULTY[key].label}` : DIFFICULTY_LABEL[key]}
                </button>
              ))}
            </div>
            <small className="muted">
              {mode === "RAID"
                ? `เกราะบอส ${RAID_DIFFICULTY[difficulty].shieldLayers} ชั้น · HP บอส ×${RAID_DIFFICULTY[difficulty].hpMult}`
                : (mode === "TOURNAMENT" ? TOURNAMENT_HINT : DIFFICULTY_HINT)[difficulty]}
            </small>
          </div>
          {mode === "RAID" && (
            <div>
              <p className="arena-label">🐉 บอสยักษ์</p>
              <div className="segmented">
                <button type="button" className={bossMode === "AUTO" ? "active" : ""} onClick={() => setBossMode("AUTO")}>🎲 สุ่มบอสให้</button>
                <button type="button" className={bossMode === "PICK" ? "active" : ""} onClick={() => setBossMode("PICK")}>✋ เลือกบอสเอง</button>
              </div>
              {bossMode === "PICK" && (
                <div className="arena-pick-grid compact raid-boss-grid">
                  {bossCatalog.map((boss) => {
                    const gmax = gigantamaxFormsFor(boss.external_id)[0];
                    return (
                      <button type="button" key={boss.id} className={"arena-pick" + (bossId === boss.id ? " picked" : "")} onClick={() => setBossId(boss.id)}>
                        <img src={gmax?.image_url ?? boss.image_url} alt="" loading="lazy" />
                        <strong>{gmax ? gmax.name : boss.name}</strong>
                        <TypeBadges primary={boss.type_primary} secondary={boss.type_secondary} iconOnly />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {(mode === "DUEL" || mode === "RAID") && (
            <div>
              <p className="arena-label">{mode === "RAID" ? "ทีมของคุณ (1-2 ตัว ร่วมสู้กับลูก)" : "ทีมของฉัน"}</p>
              <div className="segmented">
                <button type="button" className={teamMode === "AUTO" ? "active" : ""} onClick={() => setTeamMode("AUTO")}>🎲 สุ่มให้</button>
                <button type="button" className={teamMode === "PICK" ? "active" : ""} onClick={() => setTeamMode("PICK")}>✋ เลือกเอง</button>
              </div>
              {picking && (
                <div className="arena-parent-pick">
                  <small className="muted">
                    {mode === "RAID"
                      ? "เลือก 1-2 ตัวเพื่อไปจับคู่คอมโบกับลูก · ลูกจะเห็นทีมนี้ก่อนเลือกทีม"
                      : `แตะเรียงลำดับ 1-2-3 · เลือกได้ 1-3 ตัวที่ใช้ได้ในระดับ${DIFFICULTY_LABEL[difficulty]} · ลูกจะเห็นทีมนี้ก่อนเลือกทีม`}
                  </small>
                  {picks.length > 0 && (
                    <div className="arena-parent-picked">
                      {picks.map((id, index) => {
                        const monster = catalog.find((entry) => entry.id === id);
                        return monster ? (
                          <button type="button" key={id} onClick={() => togglePick(id)} aria-label={"เอา " + monster.name + " ออก"}>
                            <span className="arena-pick-order">{index + 1}</span>
                            <img src={monster.image_url} alt="" />
                            <small>{monster.name} ✕</small>
                          </button>
                        ) : null;
                      })}
                    </div>
                  )}
                  <div className="arena-parent-filters">
                    <input className="reason-input" placeholder="ค้นหาชื่อ" value={search} onChange={(e) => setSearch(e.target.value)} />
                    <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                      <option value="">ทุกธาตุ</option>
                      {types.map((type) => <option key={type} value={type}>{TYPE_INFO[type]?.icon} {TYPE_INFO[type]?.th ?? type}</option>)}
                    </select>
                  </div>
                  <div className="arena-pick-grid compact">
                    {shown.map((monster) => {
                      const order = picks.indexOf(monster.id);
                      const stats = computeStats(monster);
                      return (
                        <button type="button" key={monster.id} className={"arena-pick" + (order >= 0 ? " picked" : "")} onClick={() => togglePick(monster.id)}>
                          {order >= 0 && <span className="arena-pick-order">{order + 1}</span>}
                          <img src={monster.image_url} alt="" loading="lazy" />
                          <strong>{monster.name}</strong>
                          <span className={"rarity rarity-" + monster.rarity.toLowerCase()}>{monster.rarity}</span>
                          <TypeBadges primary={monster.type_primary} secondary={monster.type_secondary} iconOnly />
                          <small>❤️{stats.hp} ⚔️{stats.atk} 🛡️{stats.def}</small>
                        </button>
                      );
                    })}
                  </div>
                  {shown.length === 0 && <p className="muted">ไม่พบตัวละคร</p>}
                </div>
              )}
            </div>
          )}
          <div>
            <p className="arena-label">{mode === "TOURNAMENT" ? "สนามรอบแรก (รอบต่อไปสุ่มสนามใหม่)" : "สนาม"}</p>
            <div className="arena-themes">
              <button type="button" className={theme === "RANDOM" ? "active" : ""} onClick={() => setTheme("RANDOM")}>
                <strong>🎲 สุ่ม</strong><small>ลุ้นกันเลย</small>
              </button>
              {THEME_KINDS.map((kind) => (
                <button type="button" key={kind} className={"theme-" + kind.toLowerCase() + (theme === kind ? " active" : "")} onClick={() => setTheme(kind)}>
                  <strong>{THEMES[kind].icon} {THEMES[kind].label}</strong><small>{THEMES[kind].rule}</small>
                </button>
              ))}
            </div>
          </div>
          <label>
            {mode === "TOURNAMENT" ? "รางวัลถ้าลูกเป็นแชมป์ (0-200 แต้ม)" : mode === "RAID" ? "รางวัลถ้าช่วยกันปราบบอสสำเร็จ (0-200 แต้ม)" : "รางวัลถ้าลูกชนะ (0-200 แต้ม)"}
            <input className="reason-input" type="number" inputMode="numeric" min={0} max={200} step={1} value={prize} onChange={(e) => setPrize(Number(e.target.value))} required />
            <small className="muted">{mode === "TOURNAMENT" ? "ตกรอบได้ +10 ต่อรอบที่ไปถึง" : "แพ้ได้ +10"} · ลูกรับรางวัล Arena/Raid ได้วันละ 3 ห้อง</small>
          </label>
          {mode === "RAID" && (
            <div className="raid-stake-field">
              <label>
                🎁 ข้อตกลงพิเศษครอบครัว (ไม่บังคับ)
                <input
                  className="reason-input"
                  maxLength={120}
                  value={stake}
                  onChange={(e) => setStake(e.target.value)}
                  placeholder="เช่น ชนะบอสได้กินไอติม หรือพ่อเล่านิทานเพิ่ม 1 เรื่อง"
                />
              </label>
              <div className="raid-stake-presets">
                {RAID_STAKES.map((preset) => (
                  <button type="button" key={preset} className={stake === preset ? "active" : ""} onClick={() => setStake(stake === preset ? "" : preset)}>
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}
          {mode === "DUEL" && (
            <>
              <label className="arena-toggle">
                <input type="checkbox" checked={autoParent} onChange={(e) => setAutoParent(e.target.checked)} />
                ให้ระบบเล่นแทนฉัน
              </label>
              {!autoParent && <p className="muted">เมื่อทั้งสองคนพร้อม เกมจะสุ่มว่าใครได้เริ่มก่อน</p>}
              <div>
                <button type="button" className="catalog-toggle" aria-expanded={showBlockPicker} onClick={() => setShowBlockPicker(!showBlockPicker)}>
                  🔒 บล็อกโปเกมอน ({blocks.length} ตัว)
                </button>
                {showBlockPicker && <ArenaBlockPicker selected={blocks} onChange={setBlocks} disabled={busy} />}
              </div>
            </>
          )}
          <button disabled={busy || (picking && picks.length === 0)} className="submit-button earn" type="submit">
            {busy ? "กำลังสร้าง..." : picking && picks.length === 0 ? "เลือกทีมอย่างน้อย 1 ตัว" : "สร้างห้อง"}
          </button>
          {message && <p className="feedback">{message}</p>}
        </form>
      </section>
      {historyPanel}
      </>
    );
  }

  if (view.room.status === "WAITING" || view.room.status === "PICKING") {
    return (
      <section className="panel arena-lobby">
        <div className="section-heading">
          <h2>{view.room.mode === "TOURNAMENT" ? "🏟️ ทัวร์นาเมนต์" : "⚔️ ห้อง Arena"}</h2>
          <span>{DIFFICULTY_LABEL[view.room.difficulty]} · {view.room.mode === "TOURNAMENT" ? "แชมป์ได้" : "ชนะได้"} ⭐ {view.room.prize}</span>
        </div>
        {view.room.theme && <p className="arena-status">{THEMES[view.room.theme].icon} {THEMES[view.room.theme].label}</p>}
        <p className="muted">ให้ลูกกด "⚔️ Arena" แล้วใส่รหัสนี้</p>
        <div className="arena-code" aria-label={"รหัสห้อง " + view.room.code.split("").join(" ")}>{view.room.code}</div>
        <p className="arena-status">
          {view.room.status === "WAITING" ? "⏳ รอลูกเข้าห้อง..." : "🤔 " + view.room.child_name + " กำลังเลือกทีม..."}
        </p>
        {view.room.mode === "DUEL" && (
          <div className="arena-block-picker">
            <p>🔒 {(view.blocked_characters ?? []).map((monster) => monster.name).join(", ") || "ยังไม่มีโปเกมอนที่ถูกบล็อก"}</p>
            {blockEdits ? (
              <>
                <ArenaBlockPicker selected={blockEdits} onChange={setBlockEdits} disabled={busy} />
                <div className="arena-block-chips">
                  <button type="button" className="catalog-toggle" disabled={busy} onClick={() => { void saveBlocks(); }}>บันทึกรายการบล็อก</button>
                  <button type="button" className="link-button" disabled={busy} onClick={() => { setBlockEdits(null); setMessage(""); }}>ยกเลิก</button>
                </div>
                {message && <p className="feedback" role="alert">{message}</p>}
              </>
            ) : <button type="button" className="catalog-toggle" onClick={() => setBlockEdits(view.blocked_characters ?? [])}>แก้รายการบล็อก</button>}
          </div>
        )}
        {(view.stage_teams ?? [view.parent_team]).map((team, round) => (
          <div key={round}>
            <p className="arena-label">
              {view.stage_teams ? TOURNAMENT_STAGES[round].icon + " " + TOURNAMENT_STAGES[round].label : "ทีมของคุณ (ลูกจะเห็นก่อนเลือกทีม)"}
            </p>
            <div className="arena-team-preview">
              {team.map((monster) => (
                <div key={monster.id}>
                  <img src={monster.image_url} alt={monster.name} />
                  <strong>{monster.name}</strong>
                  <TypeBadges primary={monster.type_primary} secondary={monster.type_secondary} iconOnly />
                </div>
              ))}
            </div>
          </div>
        ))}
        <button className="link-button login-alt" onClick={cancel}>ปิดห้อง</button>
      </section>
    );
  }

  return (
    <>
      <BattleView key={view.room.code + ":" + view.room.stage} view={view} onView={setView} />
      {view.room.status === "FINISHED" && (
        <>
          <button className="submit-button earn arena-again" onClick={() => setView(null)}>สร้างห้องใหม่</button>
          {historyPanel}
        </>
      )}
    </>
  );
}
