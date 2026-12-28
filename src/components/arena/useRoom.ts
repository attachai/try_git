import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import type { BattleState, Side, ThemeKind, WeatherKind } from "../../../shared/arena";

export type ArenaCharacter = { id: string; external_id?: string | null; name: string; image_url: string; rarity: string; type_primary: string; type_secondary: string | null };
export type RoomView = {
  room: {
    code: string;
    status: "WAITING" | "PICKING" | "BATTLE" | "FINISHED" | "CANCELLED";
    difficulty: "EASY" | "NORMAL" | "HARD";
    prize: number;
    auto_parent: boolean;
    version: number;
    winner: Side | null;
    reward_points: number;
    parent_name: string;
    child_name: string | null;
    my_side: Side;
    emote_seq: number;
    weather: WeatherKind;
    theme: ThemeKind | null;
    mode: "DUEL" | "TOURNAMENT";
    stage: number;
    rematch_status?: "NONE" | "REQUESTED" | "ACCEPTED" | "DECLINED";
    rematch_code?: string | null;
  };
  parent_team: ArenaCharacter[];
  blocked_characters?: ArenaCharacter[];
  stage_teams: ArenaCharacter[][] | null;
  results: RoomResults | null;
  state: BattleState | null;
  mvp: { name: string; damage: number } | null;
  xp_awards: { name: string; gained: number; level: number; levels_gained: number }[] | null;
  emotes: { seq: number; side: Side; emoji: string; at: number }[];
};

// Rank, achievements, and quests earned when the room finished.
export type RoomResults = {
  rp: { before: number; after: number; delta: number; limited: boolean };
  rank_ups: { key: string; icon: string; label: string; bonus: number }[];
  achievements: { code: string; icon: string; label: string; points: number }[];
  quests: { code: string; icon: string; label: string; points: number }[];
};

export const POLL_MS = 1500;
const OPEN = ["WAITING", "PICKING", "BATTLE"];

export const DIFFICULTY_LABEL = { EASY: "ง่าย", NORMAL: "กลาง", HARD: "ยาก" } as const;

// Keeps a room in sync by polling the server while it's still in play.
export function useRoom(initial: RoomView | null) {
  const [view, setView] = useState<RoomView | null>(initial);
  // A poll is worth re-rendering when the battle moved or a new emoji arrived.
  const seen = useRef(initial);

  function accept(next: RoomView | null) {
    seen.current = next;
    setView(next);
  }

  const code = view?.room.code;
  const rematchPending = view?.room.status === "FINISHED"
    && (view.room.rematch_status === undefined || view.room.rematch_status === "NONE" || view.room.rematch_status === "REQUESTED");
  const open = view ? OPEN.includes(view.room.status) || rematchPending : false;
  useEffect(() => {
    if (!code || !open) return;
    let active = true;
    const timer = window.setInterval(() => {
      api<RoomView>("/api/arena/rooms/" + code)
        .then((next) => {
          const current = seen.current?.room;
          if (!active || current?.code !== code) return;
          if (next.room.version >= current.version && next.room.emote_seq >= current.emote_seq
              && (next.room.version > current.version || next.room.emote_seq > current.emote_seq)) accept(next);
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => { active = false; window.clearInterval(timer); };
  }, [code, open]);

  return { view, setView: accept };
}
