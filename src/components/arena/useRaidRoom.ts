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
const IDLE_POLL_MS = 3000;
const FINISHED_POLL_MAX_MS = 5 * 60 * 1000;

export function useRaidRoom(initial: RaidViewData | null) {
  const [view, setView] = useState<RaidViewData | null>(initial);
  const seen = useRef(initial);

  function accept(next: RaidViewData | null) {
    seen.current = next;
    setView(next);
  }

  const code = view?.room.code;
  const status = view?.room.status;
  const rematchPending = status === "FINISHED"
    && (view?.room.rematch_status === undefined || view.room.rematch_status === "NONE" || view.room.rematch_status === "REQUESTED");
  const open = view ? OPEN.includes(view.room.status) || rematchPending : false;
  const intervalMs = status === "WAITING" || status === "FINISHED" ? IDLE_POLL_MS : POLL_MS;

  useEffect(() => {
    if (!code || !open) return;
    let active = true;
    const startedAt = Date.now();

    function pollOnce() {
      if (!active || document.hidden) return;
      if (status === "FINISHED" && Date.now() - startedAt > FINISHED_POLL_MAX_MS) return;
      const cur = seen.current?.room;
      const query = cur && cur.code === code ? `?v=${cur.version}&e=${cur.emote_seq}` : "";
      api<RaidViewData | { unchanged: true }>("/api/raid/rooms/" + code + query)
        .then((next) => {
          if (!active || "unchanged" in next) return;
          const current = seen.current?.room;
          if (!current || current.code !== code) return;
          if (
            next.room.version >= current.version &&
            next.room.emote_seq >= current.emote_seq &&
            (next.room.version > current.version || next.room.emote_seq > current.emote_seq)
          ) {
            accept(next);
          }
        })
        .catch(() => undefined);
    }

    const timer = window.setInterval(pollOnce, intervalMs);
    const onVisible = () => { if (!document.hidden) pollOnce(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [code, open, status, intervalMs]);

  return { view, setView: accept };
}
