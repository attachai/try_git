import { megaFormsFor } from "../../shared/mega";

export default function MegaBadge({ externalId, showForms = false }: { externalId?: string | null; showForms?: boolean }) {
  const forms = megaFormsFor(externalId);
  if (!forms.length) return null;
  return (
    <span className="mega-badge">
      💎 {showForms ? forms.map((form) => form.name).join(" / ") : "ใช้เมก้าได้"}
    </span>
  );
}
