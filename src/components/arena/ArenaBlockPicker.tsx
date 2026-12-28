import { useEffect, useState } from "react";
import { ARENA_BLOCK_LIMIT } from "../../../shared/arena";
import { api } from "../../lib/api";
import CatalogSearch, { CATALOG_PAGE_SIZE, matchesPokemon } from "../CatalogSearch";
import type { ArenaCharacter } from "./useRoom";

type Props = {
  selected: ArenaCharacter[];
  onChange: (characters: ArenaCharacter[]) => void;
  disabled: boolean;
};

export default function ArenaBlockPicker({ selected, onChange, disabled }: Props) {
  const [catalog, setCatalog] = useState<ArenaCharacter[]>([]);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(CATALOG_PAGE_SIZE);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    api<{ characters: ArenaCharacter[] }>("/api/arena/characters?purpose=block", { signal: controller.signal })
      .then(({ characters }) => {
        if (controller.signal.aborted) return;
        setCatalog(characters);
        setStatus("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setStatus("error"); });
    return () => controller.abort();
  }, [attempt]);

  const matches = catalog.filter((monster) => matchesPokemon({ ...monster, external_id: monster.external_id ?? null }, search));
  const selectedIds = new Set(selected.map((monster) => monster.id));
  const full = selected.length >= ARENA_BLOCK_LIMIT;

  return (
    <div className="arena-block-picker">
      <p className="muted">บล็อกเฉพาะการเลือกทีมของเด็กในห้องนี้ จะเว้นว่างก็ได้</p>
      <p className="arena-label" role="status">บล็อกแล้ว {selected.length}/{ARENA_BLOCK_LIMIT} ตัว</p>
      {selected.length > 0 && (
        <div className="arena-block-chips">
          {selected.map((monster) => (
            <button key={monster.id} type="button" className="catalog-toggle" disabled={disabled}
              aria-label={"ยกเลิกบล็อก " + monster.name}
              onClick={() => onChange(selected.filter((choice) => choice.id !== monster.id))}>
              {monster.name} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
      {status === "loading" && <p role="status">กำลังโหลดรายชื่อโปเกมอน…</p>}
      {status === "error" && <button type="button" className="catalog-toggle" onClick={() => { setStatus("loading"); setAttempt(attempt + 1); }}>โหลดรายชื่ออีกครั้ง</button>}
      {status === "ready" && (
        <>
          <CatalogSearch value={search} onChange={(value) => { setSearch(value); setLimit(CATALOG_PAGE_SIZE); }} />
          {matches.length === 0 && <p className="muted">ไม่พบโปเกมอนที่ค้นหา</p>}
          <div className="arena-block-options">
            {matches.slice(0, limit).map((monster) => {
              const blocked = selectedIds.has(monster.id);
              return (
                <button type="button" className="catalog-toggle" key={monster.id}
                  aria-pressed={blocked} disabled={disabled || (full && !blocked)}
                  onClick={() => onChange(blocked ? selected.filter((choice) => choice.id !== monster.id) : [...selected, monster])}>
                  <img src={monster.image_url} alt="" loading="lazy" />
                  <span>{monster.name}{blocked ? " · บล็อกแล้ว" : ""}</span>
                </button>
              );
            })}
          </div>
          {matches.length > limit && <button type="button" className="catalog-toggle" onClick={() => setLimit(limit + CATALOG_PAGE_SIZE)}>แสดงเพิ่ม</button>}
        </>
      )}
    </div>
  );
}
