export function matchesPokemon(entry: { name: string; external_id: string | null }, query: string) {
  const text = query.trim().replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - 0x0e50));
  if (/^#?\s*\d+$/.test(text)) {
    return entry.external_id !== null && Number(entry.external_id) === Number(text.replace("#", ""));
  }
  const normalize = (value: string) => value.normalize("NFKD").toLowerCase().replace(/[\s\p{M}\p{P}]/gu, "");
  return normalize(entry.name).includes(normalize(text));
}

export const CATALOG_PAGE_SIZE = 24;

export default function CatalogSearch({ value, onChange }: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="catalog-search">
      <span aria-hidden="true">⌕</span>
      <input type="search" aria-label="ค้นหาโปเกมอน" placeholder="ค้นหาชื่อหรือเลข Pokédex" value={value}
        onChange={(event) => onChange(event.target.value)} autoComplete="off" />
      {value && <button type="button" onClick={() => onChange("")} aria-label="ล้างคำค้น">×</button>}
    </div>
  );
}
