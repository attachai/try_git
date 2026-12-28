import { ALL_TYPES } from "./battle";

export const STELLAR = "Stellar";
// Array positions are part of the battle action payload.
export const TERA_TYPES: readonly string[] = [...ALL_TYPES, STELLAR];
export const TERA_BONUS = 1.2;
export const TERA_BLAST_POWER = 1.35;

export type TeraForm = { type: string; boostedTypes: string[] };

export function teraAttackBoost(tera: TeraForm | undefined, moveType: string) {
  if (!tera) return 1;
  if (tera.type !== STELLAR) return tera.type === moveType ? TERA_BONUS : 1;
  if (tera.boostedTypes.includes(moveType)) return 1;
  tera.boostedTypes.push(moveType);
  return TERA_BONUS;
}
