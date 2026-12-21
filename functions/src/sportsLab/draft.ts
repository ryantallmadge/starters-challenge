import { FieldPath } from "firebase-admin/firestore";
import { firestore, Collections } from "../admin.js";
import { enqueueDraftAutoPick } from "../challenge/lib/enqueueDraftAutoPick.js";
import { asRecord, sportsLabName, type SportsLabSlate } from "./slates.js";
import { activeTurn, chooseAutomaticPick, turnDue } from "./turns.js";

type PickRequest =
  | { mode: "manual"; playerId: string; token: string }
  | { mode: "automatic"; expectedPick: number };

async function applyPick(userId: string, contestId: string, request: PickRequest) {
  const contests = firestore.collection(Collections.USER_CONTESTS);
  const user = contests.doc(userId);
  const active = firestore.collection(Collections.ACTIVE_DRAFTS).doc(contestId);
  const result = await firestore.runTransaction(async tx => {
    const current = asRecord((await tx.get(user)).get("contests")?.[contestId]);
    const draft = asRecord(current.draft);
    const slate = current.slate as SportsLabSlate | undefined;
    if (current.stage !== "draft" || slate?.source !== sportsLabName ||
      (request.mode === "manual" && draft.token !== request.token)) {
      return { noop: "No active draft" };
    }

    const now = Date.now();
    const lock = Date.parse(slate.start_time);
    const deadline = Date.parse(String(draft.next_pick_time));
    if (!(lock > now)) return { noop: "Draft time has ended" };
    if (draft.on_the_clock !== userId) return { noop: "You are not on the clock" };
    if (!Number.isFinite(deadline)) return { noop: "Draft clock is unavailable" };
    if (request.mode === "manual" && now >= deadline) return { noop: "Time expired. An automatic pick is pending." };
    if (request.mode === "automatic" && (draft.current_pick !== request.expectedPick || now < deadline)) {
      return { noop: "Turn is not due" };
    }

    const round = Number(draft.round) - 1;
    const picks = asRecord(current.picks);
    const eligible = (slate.tiers[round]?.players ?? [])
      .flatMap(id => slate.players[id] && !slate.players[id].picked ? [slate.players[id]] : []);
    const isSystem = current.bot_user_id === userId;
    const pickId = request.mode === "manual" ? request.playerId : chooseAutomaticPick(eligible, isSystem);
    if (!pickId || picks[round] || !eligible.some(player => player.id === pickId)) {
      return { noop: "That player is unavailable for this round" };
    }

    const opponentId = asRecord(current.oppenent).id;
    if (typeof opponentId !== "string" || !opponentId || opponentId === userId) return { noop: "No active opponent" };
    const opponent = contests.doc(opponentId);
    const other = asRecord((await tx.get(opponent)).get("contests")?.[contestId]);
    if (other.stage !== "draft" || asRecord(other.oppenent).id !== userId) return { noop: "No active opponent" };

    const pickNumber = Number(draft.current_pick) + 1;
    const next = Array.isArray(draft.order) ? draft.order[pickNumber] : undefined;
    const madeAt = new Date(now).toISOString();
    const due = turnDue(now, lock, next === current.bot_user_id);
    const nextDraft = next ? {
      round: 1 + Math.floor(pickNumber / 2), current_pick: pickNumber,
      on_the_clock: next, last_pick_time: madeAt, next_pick_time: due,
    } : {};
    const lastPick = Date.parse(String(draft.last_pick_time));
    const updatedPlayer = {
      ...slate.players[pickId], picked: 1, tie_breaker: Number.isFinite(lastPick) ? Math.max(0, now - lastPick) : 0,
    };

    const base = ["contests", contestId];
    for (const ref of [user, opponent]) {
      const ownPick = ref.id === userId;
      const pickPath = ownPick ? [...base, "picks", String(round)] : [...base, "oppenent", "picks", String(round)];
      const state = ownPick ? draft : asRecord(other.draft);
      tx.update(ref,
        new FieldPath(...pickPath), pickId,
        new FieldPath(...base, "slate", "players", pickId), updatedPlayer,
        new FieldPath(...base, "stage"), next ? "draft" : "live",
        new FieldPath(...base, "draft"), { ...state, ...nextDraft },
      );
    }

    if (typeof next === "string") tx.set(active, activeTurn([userId, opponentId], next, pickNumber, due, slate.id));
    else tx.delete(active);
    return { pick_made: true as const, next, pickNumber, due };
  });

  if (typeof result.next === "string" && result.pickNumber !== undefined && result.due) {
    try {
      await enqueueDraftAutoPick(contestId, result.next, result.pickNumber, result.due);
    } catch (error) {
      console.error("Could not queue Sports Lab auto-pick; maintenance will retry it", { contestId, error });
    }
  }
  return result.noop ? { noop: result.noop } : { pick_made: true };
}

export function pickSportsLab(userId: string, contestId: string, pickId: string, token: string) {
  return applyPick(userId, contestId, { mode: "manual", playerId: pickId, token });
}

export async function autoPickSportsLab(userId: string, contestId: string, expectedPick: number) {
  return applyPick(userId, contestId, { mode: "automatic", expectedPick });
}
