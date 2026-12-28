import { Fragment, useEffect, useState } from "react";
import { api } from "../lib/api";
import { TypeBadges, typeLabel } from "./TypeBadge";
import CatalogSearch, { CATALOG_PAGE_SIZE, matchesPokemon } from "./CatalogSearch";
import MegaBadge from "./MegaBadge";
import MegaArtwork from "./MegaArtwork";
import { megaFormsFor } from "../../shared/mega";
import { canDynamax, dynamaxAppearance, gigantamaxFormsFor, maxMoveFor } from "../../shared/dynamax";

type Entry = {
  id: string; external_id: string | null; name: string; image_url: string; rarity: string;
  type_primary: string; type_secondary: string | null; price: number;
  evolves_from: string | null; evolves_via_form: string | null; registered: number;
};
type DexSet = { set: string; total: number; registered: number; bonus: number; claimed: boolean };
type Dex = { total: number; registered: number; entries: Entry[]; sets: DexSet[] };
type Filter = "all" | "have" | "missing" | "mega" | "dynamax" | "gigantamax";

const ALL_SET = "ALL";
// Sets shown before "ดูทั้งหมด"; the API already sorts them closest-to-complete first.
const SETS_PREVIEW = 4;

function howToGet(entry: Entry) {
  const methods: string[] = [];
  if (entry.evolves_from) {
    const via = entry.evolves_via_form ? " ผ่านร่าง " + entry.evolves_via_form : "";
    methods.push("วิวัฒนาการจาก " + entry.evolves_from + via);
  }
  if (entry.price > 0) methods.push("ซื้อในร้าน ⭐ " + entry.price + " หรือลุ้นจากกล่องสุ่ม");
  return methods.join(" · ") || "ยังไม่มีวิธีได้ตัวนี้";
}

type Props = {
  onChanged: () => Promise<void>;
  onCelebrate: (title: string, detail: string) => void;
};

export default function Pokedex({ onChanged, onCelebrate }: Props) {
  const [dex, setDex] = useState<Dex | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(CATALOG_PAGE_SIZE);
  const [selected, setSelected] = useState<string | null>(null);
  const [showAllSets, setShowAllSets] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    setDex(await api<Dex>("/api/pokedex"));
  }

  useEffect(() => {
    load().catch(() => setMessage("โหลดสมุดสะสมไม่สำเร็จ"));
  }, []);

  async function claim(set: DexSet) {
    if (busy) return;
    try {
      setBusy(true);
      setMessage("");
      await api("/api/pokedex/claim", { method: "POST", body: JSON.stringify({ set: set.set }) });
      await Promise.all([load(), onChanged()]);
      onCelebrate(set.set === ALL_SET ? "สะสมครบทุกตัว! 🏆" : "ครบชุด " + set.set + "! 📖", "ได้โบนัส +" + set.bonus + " คะแนน");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "รับรางวัลไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  if (!dex) return <section className="panel" role="status">
    <p>{message || "กำลังเปิดสมุดสะสม…"}</p>
    {message && <button className="link-button" onClick={() => { setMessage(""); void load().catch(() => setMessage("โหลดสมุดสะสมไม่สำเร็จ")); }}>ลองใหม่</button>}
  </section>;
  const percent = dex.total ? Math.round((dex.registered / dex.total) * 100) : 0;
  const typeSets = dex.sets.filter((set) => set.set !== ALL_SET);
  // Always keep claimable sets visible so a reward is never hidden behind the toggle.
  const visibleSets = showAllSets
    ? dex.sets
    : [
        ...typeSets.filter((set, index) => index < SETS_PREVIEW || (set.registered >= set.total && !set.claimed)),
        ...dex.sets.filter((set) => set.set === ALL_SET),
      ];
  const shown = dex.entries.filter((entry) => {
    if (!matchesPokemon(entry, query)) return false;
    if (filter === "mega") return megaFormsFor(entry.external_id).length > 0;
    if (filter === "dynamax") return canDynamax(entry.external_id);
    if (filter === "gigantamax") return gigantamaxFormsFor(entry.external_id).length > 0;
    if (filter === "have") return entry.registered;
    if (filter === "missing") return !entry.registered;
    return true;
  });
  const claimable = dex.sets.filter((set) => !set.claimed && set.registered === set.total).length;

  function changeFilter(next: Filter) {
    setFilter(next);
    setLimit(CATALOG_PAGE_SIZE);
    setSelected(null);
  }

  return (
    <>
      <section className="panel catalog-panel">
        <div className="catalog-heading"><h2>สมุดสะสม</h2><span className="catalog-balance">{dex.registered}/{dex.total} ตัว</span></div>
        <div className="dex-progress" role="progressbar" aria-label="โปเกมอนที่สะสมแล้ว" aria-valuemin={0} aria-valuemax={dex.total} aria-valuenow={dex.registered}>
          <span style={{ width: percent + "%" }} />
        </div>
        <p className="muted dex-percent">สะสมแล้ว {percent}%</p>

        <details className="catalog-bonuses">
          <summary>โบนัสครบชุด{claimable > 0 ? ` · พร้อมรับ ${claimable}` : ""}</summary>
          <div className="dex-sets">
            {visibleSets.map((set) => {
              const complete = set.registered >= set.total;
              return (
                <div className={"dex-set" + (complete ? " complete" : "") + (set.set === ALL_SET ? " all" : "")} key={set.set}>
                  <div>
                    <strong>{set.set === ALL_SET ? "🏆 ครบทุกตัว" : typeLabel(set.set)}</strong>
                    <small>{set.registered}/{set.total} · +{set.bonus}</small>
                    <span className="dex-set-bar"><span style={{ width: Math.round((set.registered / set.total) * 100) + "%" }} /></span>
                  </div>
                  {set.claimed ? (
                    <span className="quest-state done">✓ รับแล้ว</span>
                  ) : complete ? (
                    <button className="quest-button approve" disabled={busy} onClick={() => claim(set)}>รับ +{set.bonus}</button>
                  ) : null}
                </div>
              );
            })}
          </div>
          {typeSets.length > SETS_PREVIEW && (
            <button className="link-button dex-more" onClick={() => setShowAllSets(!showAllSets)}>
              {showAllSets ? "ย่อ" : "ดูทั้งหมด (" + typeSets.length + " ชุด)"}
            </button>
          )}
          {message && <p className="feedback" role="alert">{message}</p>}
        </details>

        <div className="catalog-tools">
          <CatalogSearch value={query} onChange={(value) => { setQuery(value); setLimit(CATALOG_PAGE_SIZE); setSelected(null); }} />
        </div>
        <div className="segmented dex-filter">
          <button aria-pressed={filter === "all"} className={filter === "all" ? "active" : ""} onClick={() => changeFilter("all")}>ทั้งหมด</button>
          <button aria-pressed={filter === "have"} className={filter === "have" ? "active" : ""} onClick={() => changeFilter("have")}>มีแล้ว</button>
          <button aria-pressed={filter === "missing"} className={filter === "missing" ? "active" : ""} onClick={() => changeFilter("missing")}>ยังไม่มี</button>
          <button aria-pressed={filter === "mega"} className={filter === "mega" ? "active" : ""} onClick={() => changeFilter("mega")}>💎 เมก้า</button>
          <button aria-pressed={filter === "dynamax"} className={filter === "dynamax" ? "active" : ""} onClick={() => changeFilter("dynamax")}>Dynamax</button>
          <button aria-pressed={filter === "gigantamax"} className={filter === "gigantamax" ? "active" : ""} onClick={() => changeFilter("gigantamax")}>Gigantamax</button>
        </div>
        <p className="catalog-count" role="status">แสดง {Math.min(limit, shown.length)} จาก {shown.length} ตัว</p>
        <div className="dex-grid">
          {shown.slice(0, limit).map((entry) => {
            const expanded = selected === entry.id;
            const forms = expanded ? megaFormsFor(entry.external_id) : [];
            const gmax = gigantamaxFormsFor(entry.external_id);
            const showMax = expanded && canDynamax(entry.external_id);
            const max = showMax ? dynamaxAppearance(entry) : null;
            const panels = [forms.length ? "mega-gallery-" + entry.id : "", showMax ? "max-gallery-" + entry.id : ""].filter(Boolean);
            return (
              <Fragment key={entry.id}>
                <button
                  className={"dex-card" + (entry.registered ? "" : " missing") + (expanded ? " selected" : "")}
                  aria-expanded={expanded}
                  aria-controls={panels.join(" ") || undefined}
                  onClick={() => setSelected(expanded ? null : entry.id)}
                >
                  <span className="dex-number">#{String(entry.external_id ?? "?").padStart(3, "0")}</span>
                  <img src={entry.image_url} alt="" loading="lazy" />
                  <strong>{entry.name}</strong>
                  <TypeBadges primary={entry.type_primary} secondary={entry.type_secondary} iconOnly />
                  <span className={"rarity rarity-" + entry.rarity.toLowerCase()}>{entry.rarity}</span>
                  <MegaBadge externalId={entry.external_id} />
                  {gmax.length > 0 && <span className="max-badge">Gigantamax</span>}
                  {expanded && (
                    entry.registered
                      ? <TypeBadges primary={entry.type_primary} secondary={entry.type_secondary} />
                      : <small className="dex-hint">{howToGet(entry)}</small>
                  )}
                </button>
                {forms.length > 0 && (
                  <section className="dex-mega-gallery" id={"mega-gallery-" + entry.id} aria-label={"ร่างเมก้าของ " + entry.name}>
                    <h3>💎 ร่างเมก้าของ {entry.name}</h3>
                    <div className="dex-mega-forms">
                      {forms.map((form) => (
                        <figure className="dex-mega-form" key={form.name}>
                          <MegaArtwork src={form.image_url} fallback={entry.image_url} loading="lazy" />
                          <figcaption>
                            <strong>{form.name}</strong>
                            <TypeBadges primary={form.type_primary} secondary={form.type_secondary} />
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </section>
                )}
                {max && (
                  <section className="dex-mega-gallery dex-max-gallery" id={"max-gallery-" + entry.id} aria-label={"ร่างยักษ์ของ " + entry.name}>
                    <h3>☁️ ร่างยักษ์ของ {entry.name}</h3>
                    <div className="dex-mega-forms">
                      <figure className="dex-mega-form">
                        <span className="max-portrait"><MegaArtwork src={max.image_url} fallback={entry.image_url} loading="lazy" /></span>
                        <figcaption>
                          <strong>{max.name}</strong>
                          <TypeBadges primary={max.type_primary} secondary={max.type_secondary} />
                          <small>{maxMoveFor(entry).name}</small>
                        </figcaption>
                      </figure>
                      {gmax.map((form) => (
                        <figure className="dex-mega-form" key={form.name}>
                          <span className="max-portrait"><MegaArtwork src={form.image_url} fallback={entry.image_url} loading="lazy" /></span>
                          <figcaption>
                            <strong>{form.name}</strong>
                            <TypeBadges primary={form.type_primary} secondary={form.type_secondary} />
                            <small>{form.move}</small>
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </section>
                )}
              </Fragment>
            );
          })}
        </div>
        {shown.length === 0 && <p className="muted shop-empty">{query.trim() ? "ไม่พบโปเกมอนที่ตรงกับคำค้น" : filter === "missing" ? "สะสมครบแล้ว! 🎉" : "ยังไม่มีโปเกมอนในรายการนี้"}</p>}
        {limit < shown.length && <button className="catalog-more" onClick={() => setLimit((value) => value + CATALOG_PAGE_SIZE)}>แสดงโปเกมอนเพิ่ม</button>}
      </section>
    </>
  );
}
