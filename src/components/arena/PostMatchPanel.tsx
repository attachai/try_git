import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { MatchHighlights } from "../../../shared/highlights";

export type RematchStatus = "NONE" | "REQUESTED" | "ACCEPTED" | "DECLINED";

type Props<TView> = {
  endpointBase: "/api/arena/rooms/" | "/api/raid/rooms/";
  code: string;
  mySide: "CHILD" | "PARENT";
  childName: string | null;
  rematchStatus: RematchStatus;
  rematchCode: string | null;
  allowKeepTeam: boolean;
  keepTeamLabel: string;
  rerollLabel: string;
  highlights: MatchHighlights;
  onUpdateCurrent: (view: TView) => void;
  onJumpToRematch: (nextView: TView) => void;
};

export default function PostMatchPanel<TView>({
  endpointBase,
  code,
  mySide,
  childName,
  rematchStatus,
  rematchCode,
  allowKeepTeam,
  keepTeamLabel,
  rerollLabel,
  highlights,
  onUpdateCurrent,
  onJumpToRematch,
}: Props<TView>) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // When the parent accepts a rematch, automatically move the child into the new PICKING room!
  useEffect(() => {
    if (rematchStatus !== "ACCEPTED" || !rematchCode) return;
    let active = true;
    api<TView>(endpointBase + rematchCode)
      .then((nextView) => {
        if (active) onJumpToRematch(nextView);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [rematchStatus, rematchCode, endpointBase]);

  async function sendDecision(decision: "REQUEST" | "ACCEPT" | "DECLINE", keepTeam?: boolean) {
    if (busy) return;
    try {
      setBusy(true);
      setErrorMsg("");
      const res = await api<TView & { next?: TView }>(endpointBase + code + "/rematch", {
        method: "POST",
        body: JSON.stringify({ decision, ...(keepTeam !== undefined ? { keepTeam } : {}) }),
      });
      if (decision === "ACCEPT" && res.next) {
        onJumpToRematch(res.next);
      } else {
        onUpdateCurrent(res);
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "ส่งคำสั่งแก้มือไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="post-match-wrap">
      {(highlights.turningPoint || highlights.badges.length > 0) && (
        <div className="match-highlights" aria-label="ไฮไลต์และรางวัลประจำเกม">
          {highlights.turningPoint && <p className="match-turning-point">{highlights.turningPoint}</p>}
          {highlights.badges.length > 0 && (
            <div className="match-badges">
              {highlights.badges.map((badge) => (
                <div key={badge.title} className="match-badge">
                  <span className="match-badge-icon" aria-hidden="true">{badge.icon}</span>
                  <span>
                    <strong>{badge.title}</strong>
                    <small>{badge.detail}</small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={"rematch-box status-" + rematchStatus.toLowerCase()}>
        {rematchStatus === "ACCEPTED" ? (
          <p className="rematch-note" role="status">🎉 ผู้ปกครองรับคำท้าแล้ว! กำลังพาเข้าห้องแก้มือ...</p>
        ) : rematchStatus === "DECLINED" ? (
          <p className="rematch-note" role="status">
            {mySide === "CHILD" ? "😊 ผู้ปกครองขอพักก่อนนะ ไว้ค่อยมาลุยกันใหม่!" : "😊 ปฏิเสธคำขอแก้มือแล้ว (พักก่อน)"}
          </p>
        ) : mySide === "CHILD" ? (
          rematchStatus === "REQUESTED" ? (
            <p className="rematch-note waiting" role="status">⏳ ส่งคำขอแก้มือแล้ว! รอผู้ปกครองกดยอมรับนะ...</p>
          ) : (
            <div className="rematch-actions">
              <button type="button" className="submit-button rematch-btn" disabled={busy} onClick={() => sendDecision("REQUEST")}>
                {busy ? "กำลังส่งคำขอ..." : "🔥 ขอแก้มืออีกรอบ!"}
              </button>
              <small className="muted">เมื่อผู้ปกครองกดยอมรับ จะเข้าห้องใหม่ทันทีโดยไม่ต้องใส่รหัส</small>
            </div>
          )
        ) : (
          <div className="rematch-parent">
            <p className="rematch-heading" role="status">
              {rematchStatus === "REQUESTED"
                ? `🔥 ${childName || "ลูก"} ขอแก้มืออีกรอบ! ยอมรับไหม?`
                : "🔥 ชวนเล่นต่อทันที (ไม่ต้องกรอกรหัสใหม่)"}
            </p>
            <div className="rematch-parent-buttons">
              <button type="button" className="submit-button earn" disabled={busy} onClick={() => sendDecision("ACCEPT", false)}>
                {busy ? "กำลังเปิดห้อง..." : "✅ " + rerollLabel}
              </button>
              {allowKeepTeam && (
                <button type="button" className="catalog-toggle rematch-keep" disabled={busy} onClick={() => sendDecision("ACCEPT", true)}>
                  ♻️ {keepTeamLabel}
                </button>
              )}
              {rematchStatus === "REQUESTED" && (
                <button type="button" className="link-button rematch-decline" disabled={busy} onClick={() => sendDecision("DECLINE")}>
                  ❌ พักก่อน
                </button>
              )}
            </div>
          </div>
        )}
        {errorMsg && <p className="feedback" role="alert">{errorMsg}</p>}
      </div>
    </div>
  );
}
