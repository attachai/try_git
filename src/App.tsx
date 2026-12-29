import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import ConfirmDialog from "./components/ConfirmDialog";
import ProfileLogin from "./components/ProfileLogin";
import QuestBoard from "./components/QuestBoard";
import GachaBox from "./components/GachaBox";
import Pokedex from "./components/Pokedex";
import CatalogSearch, { CATALOG_PAGE_SIZE, matchesPokemon } from "./components/CatalogSearch";
import { TypeBadges } from "./components/TypeBadge";
import MegaBadge from "./components/MegaBadge";
import { TYPE_INFO, type EvolutionOption, type EvolutionStep } from "../shared/types";
import StatBlock, { LevelBar } from "./components/StatBlock";
import BuddyCard from "./components/BuddyCard";
import { displayBuddyName, friendshipInfo } from "../shared/buddy";
import ArenaParent from "./components/arena/ArenaParent";
import Adventure from "./components/Adventure";
import ArenaChild from "./components/arena/ArenaChild";
import { api } from "./lib/api";
import { ProfileAvatar, RELATION_LABEL } from "./components/ProfileLogin";

type User = { id: string; display_name: string; role: "PARENT" | "CHILD" };
type Child = { id: string; family_id?: string; display_name: string; avatar_url?: string | null; points_balance: number };
type FamilyMember = {
  family_id: string; user_id: string; display_name: string; role: "PARENT" | "CHILD";
  relation: "FATHER" | "MOTHER" | "GUARDIAN" | "CHILD"; child_id?: string | null; avatar_url?: string | null; has_pin: number;
};
type Family = { id: string; name: string; family_code: string | null; members?: FamilyMember[] };
type ParentRelation = "FATHER" | "MOTHER" | "GUARDIAN";
type HistoryItem = {
  id: string; transaction_type: string; points: number; reason: string;
  created_at: string; created_by_name?: string | null;
};
type ShopCharacter = {
  id: string; external_id: string | null; name: string; slug: string; type_primary: string; type_secondary?: string | null;
  image_url: string; price: number; rarity: string; owned: number;
  evolutions: EvolutionStep[];
};
type CollectionItem = {
  child_character_id: string; character_id: string; name: string; slug: string;
  external_id?: string | null;
  type_primary: string; type_secondary?: string | null; image_url: string; rarity: string;
  evolution_options: EvolutionOption[];
  level: number; xp: number;
  nickname?: string | null;
  friendship?: number;
  is_buddy?: boolean;
};
type ChildTab = "home" | "shop" | "collection" | "pokedex" | "history" | "arena" | "adventure";
type ParentTab = "home" | "quests" | "arena" | "history" | "family";
type PendingAction =
  | { kind: "purchase"; character: ShopCharacter }
  | { kind: "evolve"; item: CollectionItem; target: EvolutionOption }
  | null;

const EARN_REASONS = [
  "ทำการบ้าน", "อ่านหนังสือ", "ช่วยงานบ้าน", "ตื่นตรงเวลา", "เก็บของเล่น", "มีน้ำใจ",
  "แปรงฟันเอง", "อาบน้ำแต่งตัวเอง", "กินข้าวหมด", "เข้านอนตรงเวลา", "ช่วยดูแลน้อง",
  "พูดจาสุภาพ", "ทำตามข้อตกลง", "ออกกำลังกาย", "ฝึกดนตรีหรือกีฬา", "ได้คำชมจากคุณครู",
];
const DEDUCT_REASONS = [
  "เล่นเกมเกินเวลาที่ตกลง", "ไม่เก็บของหลังเล่น", "ไม่ทำการบ้าน", "ตื่นสาย", "ทะเลาะกับพี่น้อง",
  "พูดจาไม่สุภาพ", "ไม่ทำตามข้อตกลง", "โกหก", "ดูจอเกินเวลา", "กินข้าวไม่หมด",
  "เข้านอนเกินเวลา", "ไม่ช่วยงานบ้าน",
];
const OTHER_REASON = "อื่นๆ";
const NEW_FAMILY = "__new";
const AVATAR_SIZE = 256;
const AVATAR_MAX_CHARS = 200 * 1024;

// Center-crops and shrinks a photo so it fits the API's inline avatar limit.
async function resizeAvatar(file: File) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  canvas.getContext("2d")!.drawImage(
    bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE,
  );
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.5]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= AVATAR_MAX_CHARS) return url;
  }
  throw new Error("รูปใหญ่เกินไป ลองรูปอื่น");
}
const CUSTOM_AMOUNT_MIN = 10;
const CUSTOM_AMOUNT_MAX = 1000;

const RARITIES = ["COMMON", "RARE", "EPIC", "LEGENDARY"];

type HistoryFilter = { mode: "7" | "30" | "custom"; from: string; to: string };
type HistoryInfo = { range: { from: string; to: string }; summary: { count: number; earned: number; spent: number }; truncated: boolean };
const THAILAND_OFFSET_MS = 7 * 60 * 60 * 1000;
const thaiToday = () => new Date(Date.now() + THAILAND_OFFSET_MS).toISOString().slice(0, 10);
const shiftDay = (day: string, delta: number) => {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
};
const dayLabel = (day: string) => new Date(day + "T00:00:00+07:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
// D1 timestamps are UTC "YYYY-MM-DD HH:MM:SS".
const timestampLabel = (value: string) => new Date(value.replace(" ", "T") + "Z").toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
function historyQuery(filter: HistoryFilter) {
  if (filter.mode === "custom") return "?from=" + filter.from + "&to=" + filter.to;
  return "?days=" + filter.mode;
}
const customRangeValid = (filter: HistoryFilter) => Boolean(filter.from && filter.to && filter.from <= filter.to);
const hasType = (character: { type_primary: string; type_secondary?: string | null }, type: string) =>
  character.type_primary === type || character.type_secondary === type;

function EvolutionForm({ form }: { form: EvolutionOption }) {
  return (
    <span className={"evo-form rarity-ring-" + form.rarity.toLowerCase()}>
      <img src={form.image_url} alt="" loading="lazy" />
      <strong>{form.name}</strong>
      <TypeBadges primary={form.type_primary} secondary={form.type_secondary} iconOnly />
    </span>
  );
}

function EvolutionLine({ character }: { character: ShopCharacter }) {
  if (!character.evolutions.length) return <p className="evo-line none">✨ ร่างเดียว ไม่มีวิวัฒนาการ</p>;
  const bySource = new Map<string, EvolutionStep[]>();
  for (const form of character.evolutions) {
    const options = bySource.get(form.from_character_id) ?? [];
    options.push(form);
    bySource.set(form.from_character_id, options);
  }

  function renderOptions(sourceId: string) {
    const options = bySource.get(sourceId);
    if (!options) return null;
    return <ul>
      {options.map((form) => (
        <li key={form.id}>
          <span className="evo-arrow"><span aria-hidden="true">↳</span> <em>ใช้ ⭐{form.cost}</em></span>
          <EvolutionForm form={form} />
          {form.via_form && <small className="evo-via">ผ่านร่าง {form.via_form}</small>}
          {renderOptions(form.id)}
        </li>
      ))}
    </ul>;
  }

  return (
    <div className="evo-line">
      <small>🔄 สายวิวัฒนาการ</small>
      {renderOptions(character.id)}
    </div>
  );
}

function CollectionEvolution({ options, owned, busy, onSelect }: {
  options: EvolutionOption[];
  owned: Set<string>;
  busy: boolean;
  onSelect: (form: EvolutionOption) => void;
}) {
  const [first] = options;
  if (!first) return <div className="max-stage">MAX STAGE</div>;
  if (options.length === 1) {
    return <button className="evolve-button" disabled={busy || owned.has(first.id)} onClick={() => onSelect(first)}>
      {owned.has(first.id) ? "มี " + first.name + " แล้ว" : "✨ วิวัฒนาการ · ⭐ " + first.cost}
    </button>;
  }
  return (
    <details className="evo-picker">
      <summary className="evolve-button">เลือกวิวัฒนาการ ({options.length} ร่าง)</summary>
      <ul>
        {options.map((form) => (
          <li key={form.id}>
            <button className="evo-option" type="button" disabled={busy || owned.has(form.id)} onClick={() => onSelect(form)}>
              <EvolutionForm form={form} />
              <small>{owned.has(form.id) ? "มีแล้ว" : "⭐ " + form.cost}</small>
              {form.via_form && <small className="evo-via">ผ่านร่าง {form.via_form}</small>}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [child, setChild] = useState<Child | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [shop, setShop] = useState<ShopCharacter[]>([]);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>({ mode: "7", from: "", to: "" });
  const [historyInfo, setHistoryInfo] = useState<HistoryInfo | null>(null);
  const [historyError, setHistoryError] = useState("");
  // refreshHistory is called from many places; it always uses the latest filter and remembers the child.
  const historyFilterRef = useRef(historyFilter);
  historyFilterRef.current = historyFilter;
  const historyTarget = useRef("");
  const [shopType, setShopType] = useState("");
  const [shopRarity, setShopRarity] = useState("");
  const [shopQuery, setShopQuery] = useState("");
  const [shopAffordable, setShopAffordable] = useState(false);
  const [shopLimit, setShopLimit] = useState(CATALOG_PAGE_SIZE);
  const [collection, setCollection] = useState<CollectionItem[]>([]);
  const ownedCharacterIds = useMemo(() => new Set(collection.map((item) => item.character_id)), [collection]);
  const [mode, setMode] = useState<"EARN" | "DEDUCT">("EARN");
  const [amount, setAmount] = useState(50);
  const [customAmount, setCustomAmount] = useState("");
  const [reason, setReason] = useState(EARN_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [families, setFamilies] = useState<Family[]>([]);
  const [addFamilyId, setAddFamilyId] = useState(NEW_FAMILY);
  const [newFamilyName, setNewFamilyName] = useState("");
  const [newFamilyCode, setNewFamilyCode] = useState("");
  const [newChildName, setNewChildName] = useState("");
  const [newChildPin, setNewChildPin] = useState("");
  const [familyMessage, setFamilyMessage] = useState("");
  const [myRelation, setMyRelation] = useState<ParentRelation>("GUARDIAN");
  const [parentFamilyId, setParentFamilyId] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentRelation, setParentRelation] = useState<ParentRelation>("MOTHER");
  const [editingFamily, setEditingFamily] = useState<{ id: string; name: string; code: string } | null>(null);
  const [renaming, setRenaming] = useState<{ familyId: string; userId: string; name: string } | null>(null);
  const [message, setMessage] = useState("");
  const [childTab, setChildTab] = useState<ChildTab>("home");
  const [parentTab, setParentTab] = useState<ParentTab>("home");
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [celebration, setCelebration] = useState<{ title: string; detail: string } | null>(null);
  const [pendingQuestCount, setPendingQuestCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [buddyRefresh, setBuddyRefresh] = useState(0);
  const [demoLoginEnabled, setDemoLoginEnabled] = useState(false);

  const shopCandidates = useMemo(() => shop.filter((character) => matchesPokemon(character, shopQuery)
    && (!shopAffordable || (!character.owned && character.price <= (child?.points_balance ?? 0)))),
  [shop, shopQuery, shopAffordable, child?.points_balance]);
  const shopTypes = useMemo(
    () => Object.keys(TYPE_INFO).filter((type) => shop.some((character) => hasType(character, type))),
    [shop],
  );
  const shownShop = useMemo(
    () => shopCandidates.filter((character) => (!shopType || hasType(character, shopType)) && (!shopRarity || character.rarity === shopRarity)),
    [shopCandidates, shopType, shopRarity],
  );

  const activeChild = useMemo(
    () => (user?.role === "PARENT" ? children.find((c) => c.id === selectedChildId) ?? null : child),
    [children, selectedChildId, child, user],
  );
  const reasonOptions = mode === "EARN" ? EARN_REASONS : DEDUCT_REASONS;
  const isOtherReason = reason === OTHER_REASON;
  // The API requires 2-240 characters after trimming.
  const finalReason = isOtherReason ? (customReason.trim().length >= 2 ? customReason.trim() : "") : reason;
  const parsedCustomAmount = Number(customAmount);
  const isCustomAmount = customAmount !== "";
  const customAmountValid = Number.isInteger(parsedCustomAmount)
    && parsedCustomAmount >= CUSTOM_AMOUNT_MIN && parsedCustomAmount <= CUSTOM_AMOUNT_MAX;
  const finalAmount = isCustomAmount ? (customAmountValid ? parsedCustomAmount : null) : amount;

  function changeMode(next: "EARN" | "DEDUCT") {
    setMode(next);
    setReason((next === "EARN" ? EARN_REASONS : DEDUCT_REASONS)[0]);
    setCustomReason("");
  }

  async function refreshHistory(targetId: string) {
    historyTarget.current = targetId;
    const filter = historyFilterRef.current;
    if (filter.mode === "custom" && !customRangeValid(filter)) return;
    const data = await api<{ history: HistoryItem[] } & HistoryInfo>("/api/children/" + targetId + "/history" + historyQuery(filter));
    if (historyTarget.current !== targetId) return; // switched child meanwhile
    setHistory(data.history);
    setHistoryInfo({ range: data.range, summary: data.summary, truncated: data.truncated });
    setHistoryError("");
  }

  useEffect(() => {
    if (!historyTarget.current) return;
    refreshHistory(historyTarget.current).catch((error) => setHistoryError(error instanceof Error ? error.message : "โหลดประวัติไม่สำเร็จ"));
  }, [historyFilter]);

  function chooseHistoryMode(mode: HistoryFilter["mode"]) {
    if (mode !== "custom") return setHistoryFilter({ ...historyFilter, mode });
    // Start the custom range from what's on screen, so nothing jumps.
    const today = thaiToday();
    setHistoryFilter({ mode, from: historyFilter.from || historyInfo?.range.from || shiftDay(today, -6), to: historyFilter.to || today });
  }

  async function refreshChildGame(includeShop = true) {
    const [profile, collectionData, shopData] = await Promise.all([
      api<{ child: Child }>("/api/child/me"),
      api<{ child: Child; collection: CollectionItem[] }>("/api/collection"),
      includeShop ? api<{ characters: ShopCharacter[] }>("/api/shop") : Promise.resolve(null),
    ]);
    setChild(profile.child);
    if (shopData) setShop(shopData.characters);
    setCollection(collectionData.collection);
    setBuddyRefresh((n) => n + 1);
    await refreshHistory(profile.child.id);
  }

  async function setBuddyFromCollection(childCharacterId: string, name: string) {
    if (busy) return;
    try {
      setBusy(true);
      await api("/api/buddy/select", { method: "POST", body: JSON.stringify({ childCharacterId }) });
      await refreshChildGame(false);
      setCelebration({ title: "ตั้งคู่หูตัวโปรดแล้ว! 💖", detail: name + " พร้อมยืนเป็นเพื่อนบนหน้าแรกแล้ว" });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ตั้งคู่หูไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function refreshPendingQuests() {
    const data = await api<{ pending: unknown[] }>("/api/quests/pending");
    setPendingQuestCount(data.pending.length);
  }

  async function refreshAfterQuest() {
    if (user?.role === "PARENT") {
      const data = await api<{ children: Child[] }>("/api/children");
      setChildren(data.children);
      await Promise.all([refreshPendingQuests(), selectedChildId ? refreshHistory(selectedChildId) : Promise.resolve()]);
    } else {
      await refreshChildGame();
    }
  }

  async function loadDashboard(currentUser: User) {
    if (currentUser.role === "PARENT") {
      const [data, familyData] = await Promise.all([
        api<{ children: Child[] }>("/api/children"),
        api<{ families: Family[] }>("/api/families"),
      ]);
      setChildren(data.children);
      setFamilies(familyData.families);
      if (familyData.families[0]) setAddFamilyId(familyData.families[0].id);
      refreshPendingQuests().catch(() => undefined);
      const first = data.children[0];
      if (first) {
        setSelectedChildId(first.id);
        await refreshHistory(first.id);
      }
    } else {
      await refreshChildGame();
    }
  }

  useEffect(() => {
    api<{ demoLoginEnabled: boolean }>("/api/auth/config")
      .then((config) => setDemoLoginEnabled(config.demoLoginEnabled))
      .catch(() => undefined);

    api<{ user: User }>("/api/auth/me")
      .then(async ({ user: currentUser }) => {
        setUser(currentUser);
        await loadDashboard(currentUser);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (user?.role === "PARENT" && selectedChildId) {
      refreshHistory(selectedChildId).catch(() => undefined);
    }
  }, [selectedChildId, user?.role]);

  useEffect(() => { window.scrollTo(0, 0); }, [childTab, parentTab]);

  const myMembership = families.flatMap((family) => family.members ?? []).find((member) => member.user_id === user?.id);

  useEffect(() => {
    if (myMembership && myMembership.relation !== "CHILD") setMyRelation(myMembership.relation);
  }, [myMembership?.relation]);

  useEffect(() => {
    if (!celebration) return;
    const timer = window.setTimeout(() => setCelebration(null), 2400);
    return () => window.clearTimeout(timer);
  }, [celebration]);

  async function demoLogin(role: "PARENT" | "CHILD") {
    setMessage("");
    const data = await api<{ user: User }>("/api/auth/dev-login", {
      method: "POST",
      body: JSON.stringify({ role }),
    });
    setUser(data.user);
    await loadDashboard(data.user);
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
    setChildren([]);
    setChild(null);
    setHistory([]);
    setHistoryInfo(null);
    setHistoryFilter({ mode: "7", from: "", to: "" });
    historyTarget.current = "";
    setShop([]);
    setCollection([]);
    setMessage("");
    setFamilies([]);
    setFamilyMessage("");
    setParentTab("home");
    setChildTab("home");
  }

  async function refreshFamilies() {
    const [data, familyData] = await Promise.all([
      api<{ children: Child[] }>("/api/children"),
      api<{ families: Family[] }>("/api/families"),
    ]);
    setChildren(data.children);
    setFamilies(familyData.families);
    return familyData.families;
  }

  async function runFamilyAction(action: () => Promise<string>) {
    if (busy) return;
    try {
      setBusy(true);
      setFamilyMessage("");
      setFamilyMessage(await action());
    } catch (error) {
      setFamilyMessage(error instanceof Error ? error.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusy(false);
    }
  }

  function submitMyProfile(event: FormEvent) {
    event.preventDefault();
    runFamilyAction(async () => {
      await api("/api/auth/profile", {
        method: "POST",
        body: JSON.stringify({ relation: myRelation }),
      });
      await refreshFamilies();
      return "บันทึกบทบาทแล้ว";
    }).catch(() => undefined);
  }

  function submitAddParent(event: FormEvent) {
    event.preventDefault();
    runFamilyAction(async () => {
      await api("/api/parents", {
        method: "POST",
        body: JSON.stringify({ familyId: parentFamilyId || families[0]?.id, displayName: parentName, relation: parentRelation }),
      });
      const added = parentName;
      setParentName("");
      await refreshFamilies();
      return "เพิ่ม " + added + " แล้ว 🎉 เข้าสู่ระบบโดยแตะรูปแล้วใส่ PIN วันที่+เดือนปัจจุบัน (DDMM)";
    }).catch(() => undefined);
  }

  function submitEditFamily(event: FormEvent) {
    event.preventDefault();
    if (!editingFamily) return;
    const { id, name, code } = editingFamily;
    runFamilyAction(async () => {
      const saved = await api<{ family: Family }>("/api/families/update", {
        method: "POST",
        body: JSON.stringify({ familyId: id, name, familyCode: code }),
      });
      setEditingFamily(null);
      await refreshFamilies();
      return "บันทึกครอบครัว " + saved.family.name + " แล้ว · Family Code ใหม่: " + saved.family.family_code;
    }).catch(() => undefined);
  }

  function submitRename(event: FormEvent) {
    event.preventDefault();
    if (!renaming) return;
    const { familyId, userId, name } = renaming;
    runFamilyAction(async () => {
      await api("/api/members/rename", { method: "POST", body: JSON.stringify({ familyId, userId, displayName: name }) });
      setRenaming(null);
      await refreshFamilies();
      if (userId === user?.id) setUser((current) => (current ? { ...current, display_name: name.trim() } : current));
      return "เปลี่ยนชื่อเป็น " + name.trim() + " แล้ว";
    }).catch(() => undefined);
  }

  function leaveFamily(family: Family) {
    if (!window.confirm("ออกจากครอบครัว " + family.name + "? คุณจะไม่เห็นเด็กในครอบครัวนี้อีก")) return;
    runFamilyAction(async () => {
      await api("/api/families/leave", { method: "POST", body: JSON.stringify({ familyId: family.id }) });
      await refreshFamilies();
      return "ออกจากครอบครัว " + family.name + " แล้ว";
    }).catch(() => undefined);
  }

  function changeAvatar(member: FamilyMember, file: File | undefined) {
    const childId = member.child_id;
    if (!file || !childId) return;
    runFamilyAction(async () => {
      const avatarUrl = await resizeAvatar(file);
      await api("/api/children/avatar", { method: "POST", body: JSON.stringify({ childId, avatarUrl }) });
      await refreshFamilies();
      return "เปลี่ยนรูปของ " + member.display_name + " แล้ว";
    }).catch(() => undefined);
  }

  async function submitAddChild(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const isNewFamily = addFamilyId === NEW_FAMILY;

    try {
      setBusy(true);
      setFamilyMessage("");
      const created = await api<{ family: Family; child: Child }>("/api/children", {
        method: "POST",
        body: JSON.stringify({
          displayName: newChildName,
          pin: newChildPin,
          ...(isNewFamily
            ? { newFamily: { name: newFamilyName, ...(newFamilyCode.trim() ? { familyCode: newFamilyCode } : {}) } }
            : { familyId: addFamilyId }),
        }),
      });
      await refreshFamilies();
      setAddFamilyId(created.family.id);
      if (!selectedChildId) setSelectedChildId(created.child.id);
      setNewChildName("");
      setNewChildPin("");
      setNewFamilyName("");
      setNewFamilyCode("");
      setFamilyMessage(
        "เพิ่ม " + created.child.display_name + " แล้ว 🎉 ใส่ Family Code "
          + (created.family.family_code ?? "-") + " แล้วแตะรูป " + created.child.display_name + " และใส่ PIN ที่ตั้งไว้",
      );
    } catch (error) {
      setFamilyMessage(error instanceof Error ? error.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusy(false);
    }
  }

  async function submitPoints(event: FormEvent) {
    event.preventDefault();
    if (!activeChild || busy || !finalReason || finalAmount === null) return;

    try {
      setBusy(true);
      setMessage("");
      await api("/api/points", {
        method: "POST",
        body: JSON.stringify({ childId: activeChild.id, amount: finalAmount, reason: finalReason, type: mode }),
      });
      setCustomReason("");
      setCustomAmount("");
      const data = await api<{ children: Child[] }>("/api/children");
      setChildren(data.children);
      await refreshHistory(activeChild.id);
      setMessage(mode === "EARN" ? "เพิ่มคะแนนเรียบร้อย ⭐" : "หักคะแนนเรียบร้อย");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusy(false);
    }
  }

  async function confirmPendingAction() {
    if (!pendingAction || busy) return;
    const action = pendingAction;
    setPendingAction(null);

    try {
      setBusy(true);
      setMessage("");

      if (action.kind === "purchase") {
        await api("/api/shop/purchase", {
          method: "POST",
          body: JSON.stringify({ characterId: action.character.id }),
        });
        await refreshChildGame();
        setCelebration({ title: "ปลดล็อกแล้ว! 🎉", detail: action.character.name + " เข้า Collection แล้ว" });
        setChildTab("collection");
      } else {
        await api("/api/collection/evolve", {
          method: "POST",
          body: JSON.stringify({ childCharacterId: action.item.child_character_id, targetCharacterId: action.target.id }),
        });
        await refreshChildGame();
        setCelebration({ title: "Evolution สำเร็จ ✨", detail: action.item.name + " → " + action.target.name });
        setChildTab("collection");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <ProfileLogin
        demoLoginEnabled={demoLoginEnabled}
        onLoggedIn={async (loggedIn) => {
          setUser(loggedIn);
          await loadDashboard(loggedIn);
        }}
        onDemoLogin={demoLogin}
      />
    );
  }

  const isChild = user.role === "CHILD";
  const showHistory = isChild ? childTab === "history" : parentTab === "history";
  const showHome = isChild ? childTab === "home" : parentTab === "home";
  const showFamily = !isChild && parentTab === "family";
  const showArena = !isChild && parentTab === "arena";

  return (
    <>
      <main className="page-shell app-with-nav">
        <header className="topbar">
          <div>
            <p className="eyebrow">{isChild ? "Trainer mode" : "Parent mode"}</p>
            <strong>{user.display_name}</strong>
          </div>
          <button className="link-button" onClick={logout}>ออกจากระบบ</button>
        </header>

        {user.role === "PARENT" && !showFamily && !showArena && children.length > 1 && (
          <label className="child-picker">
            เด็ก
            <select value={selectedChildId} onChange={(e) => setSelectedChildId(e.target.value)}>
              {children.map((item) => <option key={item.id} value={item.id}>{item.display_name}</option>)}
            </select>
          </label>
        )}

        {user.role === "PARENT" && !showFamily && children.length === 0 && (
          <section className="panel">
            <p className="muted">ยังไม่มีเด็กในครอบครัว ไปที่แท็บ "ครอบครัว" เพื่อเพิ่มเด็กได้เลย</p>
          </section>
        )}

        {showFamily && (
          <>
            {familyMessage && <p className="feedback global-feedback">{familyMessage}</p>}

            <section className="panel">
              <div className="section-heading"><h2>ครอบครัว</h2><span>{families.length} ครอบครัว</span></div>
              {families.length === 0 ? <p className="muted">ยังไม่มีครอบครัว</p> : (
                <div className="family-list">
                  {families.map((family) => (
                    <article className="family-card" key={family.id}>
                      <div className="card-row">
                        <h3>{family.name}</h3>
                        <span className="family-code">{family.family_code ?? "ไม่มี Family Code"}</span>
                      </div>
                      {editingFamily?.id === family.id ? (
                        <form className="point-form family-edit" onSubmit={submitEditFamily}>
                          <label>
                            ชื่อครอบครัว
                            <input className="reason-input" value={editingFamily.name} onChange={(e) => setEditingFamily({ ...editingFamily, name: e.target.value })} minLength={2} maxLength={100} required />
                          </label>
                          <label>
                            Family Code (ใช้ตอนเข้าสู่ระบบ)
                            <input className="reason-input" value={editingFamily.code} onChange={(e) => setEditingFamily({ ...editingFamily, code: e.target.value.toUpperCase() })} autoCapitalize="characters" minLength={4} maxLength={20} required />
                          </label>
                          <small className="muted">เปลี่ยน Family Code แล้ว ทุกคนในครอบครัวต้องใช้รหัสใหม่ตอนเข้าสู่ระบบครั้งถัดไป</small>
                          <div className="family-edit-actions">
                            <button disabled={busy} className="submit-button earn" type="submit">บันทึก</button>
                            <button type="button" className="link-button" onClick={() => setEditingFamily(null)}>ยกเลิก</button>
                          </div>
                        </form>
                      ) : (
                        <button className="link-button" onClick={() => setEditingFamily({ id: family.id, name: family.name, code: family.family_code ?? "" })}>✏️ แก้ชื่อ / Family Code</button>
                      )}
                      <div className="member-list">
                        {(family.members ?? []).map((member) => (
                          <div className="member-row" key={member.user_id}>
                            <ProfileAvatar profile={member} size="small" />
                            {renaming?.userId === member.user_id && renaming.familyId === family.id ? (
                              <form className="member-rename" onSubmit={submitRename}>
                                <input className="reason-input" value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} maxLength={80} required autoFocus />
                                <button disabled={busy} className="quest-button" type="submit">บันทึก</button>
                                <button type="button" className="link-button" onClick={() => setRenaming(null)}>ยกเลิก</button>
                              </form>
                            ) : (
                              <div>
                                <strong>{member.display_name}{member.user_id === user.id ? " (คุณ)" : ""}</strong>
                                <small>
                                  {RELATION_LABEL[member.relation]}{member.has_pin ? "" : " · ยังไม่ได้ตั้ง PIN"}
                                  {" · "}
                                  <button className="link-button inline" onClick={() => setRenaming({ familyId: family.id, userId: member.user_id, name: member.display_name })}>เปลี่ยนชื่อ</button>
                                </small>
                              </div>
                            )}
                            {member.child_id && (
                              <label className="avatar-upload">
                                เปลี่ยนรูป
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  disabled={busy}
                                  onChange={(e) => { changeAvatar(member, e.target.files?.[0]); e.target.value = ""; }}
                                />
                              </label>
                            )}
                          </div>
                        ))}
                      </div>
                      {(family.members ?? []).filter((member) => member.relation !== "CHILD").length > 1 && (
                        <button className="link-button family-leave" onClick={() => leaveFamily(family)}>ออกจากครอบครัวนี้</button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="panel">
              <div className="section-heading"><h2>โปรไฟล์ของฉัน</h2><span>ใช้ตอนแตะรูปเพื่อเข้าสู่ระบบ</span></div>
              <p className="feedback">
                🔐 PIN ผู้ปกครองใช้ <strong>วันที่+เดือนปัจจุบัน (DDMM)</strong> เปลี่ยนอัตโนมัติทุกวัน เช่น วันที่ 4 ส.ค. คือ <code>0408</code> ไม่ต้องตั้งค่า PIN
              </p>
              <form className="point-form" onSubmit={submitMyProfile}>
                <label>
                  ฉันเป็น
                  <select value={myRelation} onChange={(e) => setMyRelation(e.target.value as ParentRelation)}>
                    <option value="FATHER">พ่อ</option>
                    <option value="MOTHER">แม่</option>
                    <option value="GUARDIAN">ผู้ปกครอง</option>
                  </select>
                </label>
                <button disabled={busy} className="submit-button earn" type="submit">{busy ? "กำลังบันทึก..." : "บันทึก"}</button>
              </form>
            </section>

            {families.length > 0 && (
              <section className="panel">
                <div className="section-heading"><h2>เพิ่มผู้ปกครอง</h2><span>เช่น แม่ หรือ พ่อ (ใช้ PIN วันที่+เดือนปัจจุบัน)</span></div>
                <form className="point-form" onSubmit={submitAddParent}>
                  {families.length > 1 && (
                    <label>
                      ครอบครัว
                      <select value={parentFamilyId || families[0].id} onChange={(e) => setParentFamilyId(e.target.value)}>
                        {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                      </select>
                    </label>
                  )}
                  <label>
                    ชื่อ
                    <input className="reason-input" value={parentName} onChange={(e) => setParentName(e.target.value)} maxLength={80} required />
                  </label>
                  <label>
                    เป็น
                    <select value={parentRelation} onChange={(e) => setParentRelation(e.target.value as ParentRelation)}>
                      <option value="MOTHER">แม่</option>
                      <option value="FATHER">พ่อ</option>
                      <option value="GUARDIAN">ผู้ปกครอง</option>
                    </select>
                  </label>
                  <button disabled={busy} className="submit-button earn" type="submit">{busy ? "กำลังบันทึก..." : "เพิ่มผู้ปกครอง"}</button>
                </form>
              </section>
            )}

            <section className="panel">
              <div className="section-heading"><h2>เพิ่มเด็ก</h2><span>ตั้งชื่อและ PIN สำหรับเข้าสู่ระบบ</span></div>
              <form className="point-form" onSubmit={submitAddChild}>
                <label>
                  ครอบครัว
                  <select value={addFamilyId} onChange={(e) => setAddFamilyId(e.target.value)}>
                    {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                    <option value={NEW_FAMILY}>＋ สร้างครอบครัวใหม่</option>
                  </select>
                </label>
                {addFamilyId === NEW_FAMILY && (
                  <>
                    <label>
                      ชื่อครอบครัว
                      <input className="reason-input" value={newFamilyName} onChange={(e) => setNewFamilyName(e.target.value)} minLength={2} maxLength={100} required />
                    </label>
                    <label>
                      Family Code (ไม่ใส่ก็ได้ ระบบจะสุ่มให้)
                      <input className="reason-input" value={newFamilyCode} onChange={(e) => setNewFamilyCode(e.target.value.toUpperCase())} autoCapitalize="characters" minLength={4} maxLength={20} />
                    </label>
                  </>
                )}
                <label>
                  ชื่อเด็ก
                  <input className="reason-input" value={newChildName} onChange={(e) => setNewChildName(e.target.value)} maxLength={80} required />
                </label>
                <label>
                  PIN (ตัวเลข 4-8 หลัก)
                  <input className="reason-input" type="password" inputMode="numeric" pattern="[0-9]{4,8}" value={newChildPin} onChange={(e) => setNewChildPin(e.target.value)} required />
                </label>
                <button disabled={busy} className="submit-button earn" type="submit">{busy ? "กำลังบันทึก..." : "เพิ่มเด็ก"}</button>
              </form>
            </section>
          </>
        )}

        {showArena && <ArenaParent kids={children} />}

        {activeChild && !showFamily && !showArena && (
          <>
            {(!isChild || showHome || showHistory || childTab === "collection") && <section className="hero-card game-hero">
              <div>
                <p className="eyebrow">คะแนนสะสม</p>
                <h1>{activeChild.display_name}</h1>
                <p className="balance"><span>⭐</span> {activeChild.points_balance.toLocaleString()} คะแนน</p>
              </div>
              <div className="avatar" aria-hidden="true">{activeChild.avatar_url ? <img src={activeChild.avatar_url} alt="" /> : isChild ? "🧒🎒" : "🧒"}</div>
            </section>}

            {message && <p className="feedback global-feedback" role="status">{message}</p>}

            {user.role === "PARENT" && showHome && (
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">Daily points</p>
                    <h2>เพิ่มหรือลดคะแนน</h2>
                  </div>
                </div>
                <div className="segmented">
                  <button className={mode === "EARN" ? "active" : ""} onClick={() => changeMode("EARN")}>＋ ให้คะแนน</button>
                  <button className={mode === "DEDUCT" ? "active danger" : ""} onClick={() => changeMode("DEDUCT")}>－ หักคะแนน</button>
                </div>

                <form className="point-form" onSubmit={submitPoints}>
                  <div className="quick-grid">
                    {[10, 20, 50, 100].map((value) => (
                      <button
                        type="button"
                        className={!isCustomAmount && amount === value ? "quick selected" : "quick"}
                        key={value}
                        onClick={() => { setAmount(value); setCustomAmount(""); }}
                      >
                        {mode === "EARN" ? "+" : "-"}{value}
                      </button>
                    ))}
                  </div>
                  <label>
                    หรือพิมพ์จำนวนเอง ({CUSTOM_AMOUNT_MIN}-{CUSTOM_AMOUNT_MAX})
                    <input
                      className={isCustomAmount && !customAmountValid ? "reason-input invalid" : "reason-input"}
                      type="number"
                      inputMode="numeric"
                      min={CUSTOM_AMOUNT_MIN}
                      max={CUSTOM_AMOUNT_MAX}
                      step={1}
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      placeholder={"เช่น " + (mode === "EARN" ? "250" : "30")}
                    />
                    {isCustomAmount && !customAmountValid && (
                      <small className="field-error">ใส่จำนวนเต็มระหว่าง {CUSTOM_AMOUNT_MIN} ถึง {CUSTOM_AMOUNT_MAX}</small>
                    )}
                  </label>
                  <label>
                    {mode === "EARN" ? "เหตุผลที่ให้คะแนน" : "เหตุผลที่หักคะแนน"}
                    <select value={reason} onChange={(e) => setReason(e.target.value)}>
                      {reasonOptions.map((option) => <option key={option}>{option}</option>)}
                      <option value={OTHER_REASON}>อื่นๆ (ระบุเอง)</option>
                    </select>
                  </label>
                  {isOtherReason && (
                    <label>
                      ระบุเหตุผล
                      <input
                        className="reason-input"
                        value={customReason}
                        onChange={(e) => setCustomReason(e.target.value)}
                        placeholder={mode === "EARN" ? "เช่น ช่วยคุณยายยกของ" : "เช่น ออกไปเล่นโดยไม่บอก"}
                        maxLength={240}
                        autoFocus
                      />
                    </label>
                  )}
                  <button disabled={busy || !finalReason || finalAmount === null} className={mode === "EARN" ? "submit-button earn" : "submit-button deduct"} type="submit">
                    {busy ? "กำลังบันทึก..." : finalAmount === null ? "ใส่จำนวนคะแนนให้ถูกต้อง" : mode === "EARN" ? "เพิ่ม " + finalAmount + " คะแนน" : "หัก " + finalAmount + " คะแนน"}
                  </button>
                </form>
              </section>
            )}

            {user.role === "PARENT" && parentTab === "quests" && (
              <QuestBoard
                role="PARENT"
                childId={activeChild.id}
                childName={activeChild.display_name}
                onChanged={refreshAfterQuest}
                onCelebrate={(title, detail) => setCelebration({ title, detail })}
              />
            )}

            {isChild && childTab === "home" && (
              <BuddyCard
                collection={collection}
                refreshKey={buddyRefresh}
                onChanged={() => refreshChildGame(false)}
                onGoShop={() => setChildTab("shop")}
              />
            )}

            {isChild && childTab === "home" && (
              <div className="game-launch">
                <button className="arena-banner adventure-banner" onClick={() => setChildTab("adventure")}><span aria-hidden="true">🗺️</span><div><strong>ออกผจญภัย</strong><small>เล่นคนเดียว · 120 ด่าน</small></div><span aria-hidden="true">›</span></button>
                <button className="arena-banner" onClick={() => setChildTab("arena")}><span aria-hidden="true">⚔️</span><div><strong>Arena</strong><small>ดวลกับครอบครัวด้วยรหัสห้อง</small></div><span aria-hidden="true">›</span></button>
              </div>
            )}

            {isChild && childTab === "adventure" && (<Adventure key={activeChild.id} childName={activeChild.display_name} onBack={() => setChildTab("home")} />)}

            {isChild && childTab === "arena" && (
              <ArenaChild collection={collection} onBack={() => setChildTab("home")} onFinished={() => refreshChildGame(false)} />
            )}

            {isChild && childTab === "home" && (
              <section className="game-stats">
                <button className="stat-card" onClick={() => setChildTab("collection")}>
                  <span className="stat-icon">🎒</span>
                  <strong>{collection.length}</strong>
                  <small>Collection</small>
                </button>
                <button className="stat-card" onClick={() => setChildTab("shop")}>
                  <span className="stat-icon">🛍️</span>
                  <strong>{shop.filter((item) => !item.owned).length}</strong>
                  <small>รอปลดล็อก</small>
                </button>
                <button className="stat-card" onClick={() => setChildTab("history")}>
                  <span className="stat-icon">🏆</span>
                  <strong>{history.filter((item) => item.points > 0).length}</strong>
                  <small>ความดีล่าสุด</small>
                </button>
              </section>
            )}

            {isChild && childTab === "home" && (
              <QuestBoard role="CHILD" childId={activeChild.id} childName={activeChild.display_name}
                onChanged={refreshAfterQuest} onCelebrate={(title, detail) => setCelebration({ title, detail })} />
            )}

            {isChild && childTab === "collection" && (
              <section className="panel">
                <div className="section-heading"><h2>ทีมของฉัน</h2><span>{collection.length} ตัว</span></div>
                {collection.length > 0 && <p className="muted">💎 ตัวที่มีป้ายเมก้าสามารถแปลงร่างชั่วคราวระหว่างต่อสู้ได้</p>}
                {collection.length === 0 ? <p className="muted">ยังไม่มีโปเกมอน <button className="link-button" onClick={() => setChildTab("shop")}>ไปเลือกที่ร้านค้า</button></p> : (
                  <div className="character-grid">
                    {collection.map((item) => {
                      const friend = friendshipInfo(item.friendship ?? 0);
                      const shown = displayBuddyName(item.name, item.nickname);
                      return (
                      <article className={"character-card owned-card" + (item.is_buddy ? " buddy-owned" : "")} key={item.child_character_id}>
                        <div className="character-art image-art"><img src={item.image_url} alt={shown} loading="lazy" /></div>
                        <div className="card-row"><h3>{shown}</h3><span className={"rarity rarity-" + item.rarity.toLowerCase()}>{item.rarity}</span></div>
                        {item.nickname && <small className="muted">({item.name})</small>}
                        <div className="type-row"><TypeBadges primary={item.type_primary} secondary={item.type_secondary} /></div>
                        <MegaBadge externalId={item.external_id} showForms />
                        <LevelBar level={item.level} xp={item.xp} />
                        {(item.friendship ?? 0) > 0 && (
                          <p className="collection-hearts">{"❤️".repeat(friend.hearts)} <small>{friend.title}</small></p>
                        )}
                        <StatBlock monster={item} />
                        {item.is_buddy ? (
                          <div className="buddy-current-tag">💖 คู่หูตัวโปรด</div>
                        ) : (
                          <button type="button" className="buddy-set-btn" disabled={busy} onClick={() => setBuddyFromCollection(item.child_character_id, shown)}>
                            ❤️ ตั้งเป็นคู่หู
                          </button>
                        )}
                        <CollectionEvolution
                          options={item.evolution_options}
                          owned={ownedCharacterIds}
                          busy={busy}
                          onSelect={(target) => setPendingAction({ kind: "evolve", item, target })}
                        />
                      </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {isChild && childTab === "pokedex" && (
              <Pokedex onChanged={refreshChildGame} onCelebrate={(title, detail) => setCelebration({ title, detail })} />
            )}

            {isChild && childTab === "shop" && (
              <details className="panel shop-surprise">
                <summary>🎁 กล่องสุ่มโปเกมอน</summary>
                <GachaBox balance={activeChild.points_balance} onChanged={refreshChildGame} />
              </details>
            )}

            {isChild && childTab === "shop" && (
              <section className="panel catalog-panel">
                <div className="catalog-heading"><h2>ร้านโปเกมอน</h2><span className="catalog-balance">⭐ {activeChild.points_balance.toLocaleString()} แต้ม</span></div>
                <div className="catalog-tools">
                  <CatalogSearch value={shopQuery} onChange={(value) => { setShopQuery(value); setShopLimit(CATALOG_PAGE_SIZE); }} />
                  <button className="catalog-toggle" aria-pressed={shopAffordable} onClick={() => { setShopAffordable(!shopAffordable); setShopLimit(CATALOG_PAGE_SIZE); }}>ซื้อไหวตอนนี้</button>
                </div>
                <div className="shop-filters">
                  <div className="shop-filter-row" role="group" aria-label="กรองตามระดับ">
                    <button aria-pressed={!shopRarity} className={shopRarity === "" ? "active" : ""} onClick={() => { setShopRarity(""); setShopLimit(CATALOG_PAGE_SIZE); }}>ทุกระดับ</button>
                    {RARITIES.map((rarity) => (
                      <button key={rarity} aria-pressed={shopRarity === rarity} className={"rarity-chip chip-" + rarity.toLowerCase() + (shopRarity === rarity ? " active" : "")} onClick={() => { setShopRarity(shopRarity === rarity ? "" : rarity); setShopLimit(CATALOG_PAGE_SIZE); }}>
                        {rarity} <small>{shopCandidates.filter((character) => character.rarity === rarity && (!shopType || hasType(character, shopType))).length}</small>
                      </button>
                    ))}
                  </div>
                  <div className="shop-filter-row types" role="group" aria-label="กรองตามธาตุ">
                    <button aria-pressed={!shopType} className={shopType === "" ? "active" : ""} onClick={() => { setShopType(""); setShopLimit(CATALOG_PAGE_SIZE); }}>ทุกธาตุ</button>
                    {shopTypes.map((type) => (
                      <button
                        key={type}
                        className={shopType === type ? "active" : ""}
                        aria-pressed={shopType === type}
                        onClick={() => { setShopType(shopType === type ? "" : type); setShopLimit(CATALOG_PAGE_SIZE); }}
                        // Keep the selected element in view in the sideways-scrolling row.
                        ref={shopType === type ? (el) => { if (el?.parentElement) el.parentElement.scrollLeft = el.offsetLeft - el.parentElement.offsetLeft - 8; } : undefined}
                      >
                        {TYPE_INFO[type].icon} {TYPE_INFO[type].th} <small>{shopCandidates.filter((character) => hasType(character, type) && (!shopRarity || character.rarity === shopRarity)).length}</small>
                      </button>
                    ))}
                  </div>
                </div>
                <p className="catalog-count" role="status">แสดง {Math.min(shopLimit, shownShop.length)} จาก {shownShop.length} ตัว</p>
                {shownShop.length === 0 && (
                  <p className="muted shop-empty">
                    ไม่พบโปเกมอนที่ตรงกับการค้นหา <button className="link-button inline" onClick={() => { setShopType(""); setShopRarity(""); setShopQuery(""); setShopAffordable(false); setShopLimit(CATALOG_PAGE_SIZE); }}>ล้างการค้นหาและตัวกรอง</button>
                  </p>
                )}
                <div className="character-grid shop-grid">
                  {shownShop.slice(0, shopLimit).map((character) => (
                    <article className="character-card shop-card" key={character.id}>
                      <div className="character-art image-art"><img src={character.image_url} alt={character.name} loading="lazy" /></div>
                      <div className="card-row"><h3>{character.name}</h3><span className={"rarity rarity-" + character.rarity.toLowerCase()}>{character.rarity}</span></div>
                      <div className="type-row">
                        <TypeBadges primary={character.type_primary} secondary={character.type_secondary} />
                      </div>
                      <details className="shop-card-details">
                        <summary>ค่าสถานะและวิวัฒนาการ</summary>
                        <StatBlock monster={character} showMatchups={false} />
                        <EvolutionLine character={character} />
                      </details>
                      <button disabled={Boolean(character.owned) || busy || character.price > activeChild.points_balance} className="buy-button" onClick={() => setPendingAction({ kind: "purchase", character })}>
                        {character.owned ? "มีแล้ว ✓" : character.price > activeChild.points_balance ? "แต้มไม่พอ · ⭐ " + character.price : "ซื้อ · ⭐ " + character.price}
                      </button>
                    </article>
                  ))}
                </div>
                {shopLimit < shownShop.length && <button className="catalog-more" onClick={() => setShopLimit((limit) => limit + CATALOG_PAGE_SIZE)}>แสดงโปเกมอนเพิ่ม</button>}
              </section>
            )}

            {(showHistory || (user.role === "PARENT" && showHome)) && (
              <section className="panel">
                <div className="section-heading"><h2>ประวัติคะแนน</h2><span>{historyInfo?.summary.count ?? history.length} รายการ</span></div>
                <div className="history-filter">
                  <div className="segmented three" role="group" aria-label="ช่วงเวลา">
                    <button className={historyFilter.mode === "7" ? "active" : ""} onClick={() => chooseHistoryMode("7")}>7 วัน</button>
                    <button className={historyFilter.mode === "30" ? "active" : ""} onClick={() => chooseHistoryMode("30")}>30 วัน</button>
                    <button className={historyFilter.mode === "custom" ? "active" : ""} onClick={() => chooseHistoryMode("custom")}>📅 เลือกช่วงวัน</button>
                  </div>
                  {historyFilter.mode === "custom" && (
                    <div className="history-dates">
                      <label>
                        ตั้งแต่
                        <input type="date" value={historyFilter.from} max={historyFilter.to || thaiToday()} onChange={(e) => setHistoryFilter({ ...historyFilter, from: e.target.value })} />
                      </label>
                      <label>
                        ถึง
                        <input type="date" value={historyFilter.to} min={historyFilter.from} max={thaiToday()} onChange={(e) => setHistoryFilter({ ...historyFilter, to: e.target.value })} />
                      </label>
                    </div>
                  )}
                  {historyFilter.mode === "custom" && !customRangeValid(historyFilter) && <p className="feedback">วันเริ่มต้องไม่เกินวันสุดท้าย</p>}
                  {historyError && <p className="feedback">{historyError}</p>}
                  {historyInfo && (
                    <div className="history-summary">
                      <span>📅 {historyInfo.range.from === historyInfo.range.to ? dayLabel(historyInfo.range.from) : dayLabel(historyInfo.range.from) + " – " + dayLabel(historyInfo.range.to)}</span>
                      <span className="positive">ได้ +{historyInfo.summary.earned}</span>
                      <span className="negative">ใช้ −{historyInfo.summary.spent}</span>
                    </div>
                  )}
                </div>
                {history.length === 0 && historyInfo && <p className="muted history-empty">ไม่มีรายการในช่วงนี้</p>}
                <div className="timeline">
                  {history.map((item) => (
                    <article className="timeline-item" key={item.id}>
                      <div className="history-main">
                        <strong className={item.points > 0 ? "positive" : "negative"}>{item.points > 0 ? "+" : ""}{item.points}</strong>
                        <div>
                          <p>{item.reason}</p>
                          <small>{item.created_by_name ?? "ระบบ"} · {timestampLabel(item.created_at)}</small>
                        </div>
                      </div>
                      <span className="type-badge">{item.transaction_type}</span>
                    </article>
                  ))}
                </div>
                {historyInfo?.truncated && <p className="muted history-empty">แสดง {history.length} รายการล่าสุด ลองเลือกช่วงวันให้สั้นลงเพื่อดูส่วนที่เหลือ</p>}
              </section>
            )}
          </>
        )}
      </main>

      <nav className="bottom-nav" aria-label="เมนูหลัก">
        {isChild ? (
          <>
            {([
              ["home", "🏠", "หน้าแรก"], ["adventure", "🗺️", "ผจญภัย"], ["shop", "🛍️", "ร้านค้า"],
              ["collection", "🎒", "ทีมของฉัน"], ["pokedex", "📖", "สมุดสะสม"], ["history", "📜", "ประวัติ"],
            ] as const).map(([tab, icon, label]) => (
              <button key={tab} className={childTab === tab ? "active" : ""} aria-current={childTab === tab ? "page" : undefined} onClick={() => setChildTab(tab)}>
                <span aria-hidden="true">{icon}</span>{label}
              </button>
            ))}
          </>
        ) : (
          <>
            <button className={parentTab === "home" ? "active" : ""} onClick={() => setParentTab("home")}><span>⭐</span>คะแนน</button>
            <button className={parentTab === "quests" ? "active" : ""} onClick={() => setParentTab("quests")}>
              <span>🎯</span>ภารกิจ
              {pendingQuestCount > 0 && <em className="nav-badge" aria-label={pendingQuestCount + " รายการรอยืนยัน"}>{pendingQuestCount}</em>}
            </button>
            <button className={parentTab === "arena" ? "active" : ""} onClick={() => setParentTab("arena")}><span>⚔️</span>Arena</button>
            <button className={parentTab === "history" ? "active" : ""} onClick={() => setParentTab("history")}><span>📜</span>ประวัติ</button>
            <button className={parentTab === "family" ? "active" : ""} onClick={() => setParentTab("family")}><span>👨‍👩‍👧</span>ครอบครัว</button>
          </>
        )}
      </nav>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction?.kind === "purchase" ? "รับ " + pendingAction.character.name + " เข้าทีม?" : pendingAction?.kind === "evolve" ? "พร้อมวิวัฒนาการ?" : ""}
        description={pendingAction?.kind === "purchase"
          ? "ใช้ ⭐ " + pendingAction.character.price + " คะแนน แล้วตัวละครจะเข้า Collection ทันที"
          : pendingAction?.kind === "evolve"
            ? pendingAction.item.name + " → " + pendingAction.target.name + " ใช้ ⭐ " + pendingAction.target.cost + " คะแนน"
              + (pendingAction.target.via_form ? " ผ่านร่าง " + pendingAction.target.via_form : "")
            : ""}
        confirmLabel={pendingAction?.kind === "evolve" ? "✨ วิวัฒนาการ" : "🎉 ปลดล็อก"}
        tone={pendingAction?.kind === "evolve" ? "evolve" : "buy"}
        imageUrl={pendingAction?.kind === "purchase" ? pendingAction.character.image_url : pendingAction?.kind === "evolve" ? pendingAction.target.image_url : null}
        onCancel={() => setPendingAction(null)}
        onConfirm={confirmPendingAction}
      />

      {celebration && (
        <div className="celebration" role="status">
          <div className="celebration-burst">✨</div>
          <strong>{celebration.title}</strong>
          <span>{celebration.detail}</span>
        </div>
      )}
    </>
  );
}
