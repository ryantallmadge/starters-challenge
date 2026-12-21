import { activeTurn } from "../../sportsLab/turns.js";
import { sportsLabName, sportsLabPickMs } from "../../sportsLab/slates.js";
import { v4 as uuidv4 } from "uuid";
import { MINUTES_DRAFT_CLOCK } from "./config.js";
import { checkUserId } from "../../utils/checkUserId.js";
import { firestore, messaging, Collections } from "../../admin.js";
import { deductCoins } from "./coins.js";
import { enqueueDraftAutoPick } from "./enqueueDraftAutoPick.js";

function shuffleArray<T>(array: T[]): T[] {
  let currentIndex = array.length;
  while (currentIndex !== 0) {
    const randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex -= 1;
    const temp = array[currentIndex];
    array[currentIndex] = array[randomIndex];
    array[randomIndex] = temp;
  }
  return array;
}

export async function joinContest(
  userId: string,
  opponentId: string,
  wager?: string,
  slateId?: string,
  contestId?: string,
  preDeductedUserIds?: string[]
): Promise<string> {
  const [homeTeamVal, awayTeamVal] = await Promise.all([
    checkUserId(opponentId),
    checkUserId(userId),
  ]);

  if (!homeTeamVal || !awayTeamVal) {
    throw new Error("Invalid user");
  }

  const homeTeam = {
    avatar: homeTeamVal.avatar,
    display_name: homeTeamVal.display_name,
    message_token: homeTeamVal.message_token,
  };

  const awayTeam = {
    avatar: awayTeamVal.avatar,
    display_name: awayTeamVal.display_name,
    message_token: awayTeamVal.message_token,
  };

  const slateDoc = slateId
    ? firestore.collection(Collections.AVAILABLE_SLATES).doc(slateId)
    : firestore.collection(Collections.SLATES).doc("current");
  const slateSnap = await slateDoc.get();
  const currentSlate = slateSnap.data();

  if (!currentSlate) {
    throw new Error("Slate not found");
  }

  const sportsLab = currentSlate.source === sportsLabName;
  if (sportsLab &&
      (currentSlate.status !== "open" || !(Date.parse(currentSlate.start_time) > Date.now()))) {
    throw new Error("Draft registration for this slate has closed.");
  }

  let pickOrder = shuffleArray([opponentId, userId]);
  let draftOrder: string[] = [];
  for (let i = 1; i <= 6; i++) {
    pickOrder = i >= 2 ? pickOrder.reverse() : pickOrder;
    draftOrder = draftOrder.concat(pickOrder);
  }

  const entryCost = currentSlate.entry_cost as number | undefined;
  if (entryCost && entryCost > 0) {
    const slateRefId = currentSlate.id as string | undefined;
    const deductions: Promise<void>[] = [];
    if (!preDeductedUserIds?.includes(userId)) {
      deductions.push(
        deductCoins(userId, entryCost, {
          type: "entry_fee",
          contest_id: slateRefId,
          opponent_id: opponentId,
        })
      );
    }
    if (!preDeductedUserIds?.includes(opponentId)) {
      deductions.push(
        deductCoins(opponentId, entryCost, {
          type: "entry_fee",
          contest_id: slateRefId,
          opponent_id: userId,
        })
      );
    }
    if (deductions.length > 0) {
      await Promise.all(deductions);
    }
  }

  const cId = contestId || uuidv4();

  const date = new Date();
  const now = date.toISOString();
  date.setMinutes(date.getMinutes() + MINUTES_DRAFT_CLOCK);
  const pickTime = sportsLab
    ? new Date(Math.min(Date.parse(currentSlate.start_time), Date.parse(now) + sportsLabPickMs)).toISOString()
    : date.toISOString();

  const contestBase = {
    slate: currentSlate,
    stage: "draft",
    slate_name: currentSlate.name || "",
    wager: wager || "Bragging Rights",
    created_at: now,
    type: wager ? "challenge" : "public",
  };

  const draftBase = {
    order: draftOrder,
    round: 1,
    on_the_clock: draftOrder[0],
    current_pick: 0,
    last_pick_time: now,
    next_pick_time: pickTime,
  };

  const userRef = firestore.collection(Collections.USER_CONTESTS).doc(userId);
  const opponentRef = firestore.collection(Collections.USER_CONTESTS).doc(opponentId);
  const activeRef = firestore.collection(Collections.ACTIVE_DRAFTS).doc(cId);
  const stateRef = firestore.collection(Collections.USER_IN_CONTEST).doc("state");
  const userContest = {
    ...contestBase, draft: { ...draftBase, token: uuidv4() },
    oppenent: { ...homeTeam, id: opponentId, message_token: null },
  };
  const opponentContest = {
    ...contestBase, draft: { ...draftBase, token: uuidv4() },
    oppenent: { ...awayTeam, id: userId, message_token: null },
  };

  if (sportsLab) {
    await firestore.runTransaction(async tx => {
      const [latestSlate, self, rival] = await Promise.all([
        tx.get(slateDoc), tx.get(userRef), tx.get(opponentRef),
      ]);
      if (latestSlate.get("status") !== "open" || !(Date.parse(latestSlate.get("start_time")) > Date.now())) {
        throw new Error("Draft registration for this slate has closed.");
      }
      const entries = Number(latestSlate.get("entry_count") ?? 0);
      const capacity = Number(latestSlate.get("max_entries"));
      if (Number.isFinite(capacity) && entries + 2 > capacity) throw new Error("This contest is full.");
      for (const account of [self, rival]) {
        const contests = account.get("contests") as Record<string, { slate?: { id?: string }; slate_id?: string; stage?: string }> | undefined;
        if (Object.entries(contests ?? {}).some(([id, item]) =>
          (item.slate?.id === currentSlate.id || item.slate_id === currentSlate.id) &&
          (id !== cId || item.stage !== "pending"))) {
          throw new Error("One of the players has already entered this slate.");
        }
      }
      tx.set(userRef, { contests: { [cId]: userContest } }, { merge: true });
      tx.set(opponentRef, { contests: { [cId]: opponentContest } }, { merge: true });
      tx.set(activeRef, activeTurn([userId, opponentId], draftOrder[0], 0, pickTime, currentSlate.id));
      tx.update(slateDoc, { entry_count: entries + 2 });
      tx.set(stateRef, { [userId]: true, [opponentId]: true }, { merge: true });
    });
  } else {
    await Promise.all([
      userRef.set({ contests: { [cId]: userContest } }, { merge: true }),
      opponentRef.set({ contests: { [cId]: opponentContest } }, { merge: true }),
      activeRef.set({ users: [userId, opponentId] }),
      stateRef.set({ [userId]: true, [opponentId]: true }, { merge: true }),
    ]);
  }

  try {
    await enqueueDraftAutoPick(cId, draftOrder[0], 0, pickTime);
  } catch (e) {
    console.error("Failed to enqueue auto-pick task:", e);
  }

  const tokens = [
    homeTeamVal.message_token,
    awayTeamVal.message_token,
  ].filter((t): t is string => !!t);

  for (const token of tokens) {
    try {
      await messaging.send({
        token,
        notification: {
          title: "Your Challenge Has Begun!",
          body: "Good luck!",
        },
      });
    } catch (e) {
      console.error("Failed to send notification:", e);
    }
  }

  return cId;
}
