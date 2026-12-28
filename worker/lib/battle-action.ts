import { z } from "zod";
import type { Action } from "../../shared/arena";
import { TERA_TYPES } from "../../shared/tera";

export const battleActionSchema = z.object({
  version: z.number().int().min(0),
  action: z.enum(["ATTACK", "SPECIAL", "GUARD", "ULTIMATE", "SWITCH", "ITEM", "MEGA", "DYNAMAX", "GIGANTAMAX", "TERA", "TERA_BLAST"] satisfies Action[]),
  target: z.number().int().min(0).max(TERA_TYPES.length - 1).optional(),
}).refine(({ action, target }) => action === "TERA" ? target !== undefined : target === undefined || target <= 2);
