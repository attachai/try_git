import { useId, useState } from "react";
import { STELLAR, TERA_TYPES } from "../../../shared/tera";
import { TYPE_INFO, typeLabel } from "../TypeBadge";

type Props = { fighterName: string; baseType: string; disabled: boolean; onSelect: (index: number) => void };

export default function TeraPicker({ fighterName, baseType, disabled, onSelect }: Props) {
  const [type, setType] = useState(TERA_TYPES.includes(baseType) ? baseType : TERA_TYPES[0]);
  const id = useId();
  const description = type === STELLAR
    ? "คงธาตุป้องกันเดิม · เพิ่มพลังครั้งแรกของแต่ละธาตุ · Tera Blast ได้เปรียบคู่แข่งที่แปลงเทรา"
    : "รับการโจมตีเป็น" + typeLabel(type) + "อย่างเดียว และเพิ่มพลังโจมตีธาตุนี้";
  return (
    <details className="tera-commands">
      <summary>💠 เทราสตัล (Terastallization)</summary>
      <p>เลือกหนึ่งร่างต่อทีมระหว่างเทรา เมก้า หรือร่างยักษ์ · ใช้ 1 เทิร์น · ฟรี</p>
      <label htmlFor={id}>เลือกธาตุเทราของ {fighterName}</label>
      <div className="tera-select">
        <select id={id} value={type} disabled={disabled} onChange={(event) => setType(event.target.value)} aria-describedby={id + "-hint"}>
          {TERA_TYPES.map((option) => (
            <option key={option} value={option}>{TYPE_INFO[option]?.icon} {TYPE_INFO[option]?.th} ({option})</option>
          ))}
        </select>
        <button type="button" className="battle-command command-tera" disabled={disabled} onClick={() => onSelect(TERA_TYPES.indexOf(type))}>
          แปลงร่างเทรา
        </button>
      </div>
      <p id={id + "-hint"} role="status">{description}</p>
    </details>
  );
}
