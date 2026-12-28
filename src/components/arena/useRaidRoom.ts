import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import type { ThemeKind, WeatherKind } from "../../../shared/arena";
import type { RaidDifficulty, RaidPlayer, RaidState } from "../../../shared/raid";
import { POLL_MS, type ArenaCharacter } from "./useRoom";

export type RaidViewData = {
  room: {
    code: string;
    status: "WAITING" | "PICKING" | "BATTLE" | "FINISHED" | "CANCELLED";
    difficulty: RaidDifficulty;
    prize: number;
    stake: string;
    version: number;
    winner: "TEAM" | "BOSS" | null;
    reward_points: number;
    parent_name: string;
    child_name: string | null;
    my_side: RaidPlayer;
    emote_seq: number;
    weather: WeatherKind;
    theme: ThemeKind | null;
    rematch_status?: "NONE" | "REQUESTED" | "ACCEPTED" | "DECLINED";
    rematch_code?: string | null;
  };
  boss: ArenaCharacter;
  parent_team: ArenaCharacter[];
  state: RaidState | null;
  xp_awards: { name: string; gained: number; level: number; levels_gained: number }[] | null;
  emotes: { seq: number; side: RaidPlayer; emoji: string; at: number }[];
};

const OPEN = ["WAITING", "PICKING", "BATTLE"];

export function useRaidRoom(initial: RaidViewData | null) {
  const [view, setView] = useState<RaidViewData | null>(initial);
  const seen = useRef(initial);

  function accept(next: RaidViewData | null) {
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
      api<RaidViewData>("/api/raid/rooms/" + code)
        .then((next) => {
          const current = seen.current?.room;
          if (!active || current?.code !== code) return;
          if (
            next.room.version >= current.version &&
            next.room.emote_seq >= current.emote_seq &&
            (next.room.version > current.version || next.room.emote_seq > current.emote_seq)
          ) {
            accept(next);
          }
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => { active = false; window.clearInterval(timer); };
  }, [code, open]);

  return { view, setView: accept };
}
