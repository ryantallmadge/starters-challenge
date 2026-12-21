import { randomUUID } from "node:crypto";
import type { DocumentData, Transaction } from "firebase-admin/firestore";
import { Collections, firestore } from "../admin.js";
import { enqueueDraftAutoPick } from "../challenge/lib/enqueueDraftAutoPick.js";
import { asRecord, sportsLabName, type SportsLabSlate } from "./slates.js";
import { activeTurn, BOT_WAIT_MS, turnDue } from "./turns.js";
import { SYSTEM_SEAT_PREFIX, SYSTEM_USERS, systemProfiles } from "./systemUsers.js";

type Participant = { id: string; display_name: string; avatar: string; is_system?: true };
type Match = { id: string; first: string; due: string };
type JoinResult = { noop?: string; added?: boolean; game_created?: boolean; contest_id?: string; match?: Match };

function profile(id: string, data: DocumentData | undefined): Participant {
  return { id, display_name: String(data?.display_name ?? "Player"), avatar: String(data?.avatar ?? "coach") };
}

function hasEntry(contests: DocumentData | undefined, id: string, allowedPending?: string) {
  return Object.entries(asRecord(contests?.contests)).some(([key, value]) => {
    const entry = asRecord(value);
    return (asRecord(entry.slate).id === id || entry.slate_id === id)
      && !(key === allowedPending && entry.stage === "pending");
  });
}

function open(data: DocumentData | undefined, now: number): data is SportsLabSlate {
  return data?.source === sportsLabName && data.status === "open"
    && data.entry_cost === 0 && data.payout === 0 && Date.parse(data.start_time) > now;
}

function hasRoom(slate: SportsLabSlate) {
  return slate.entry_count + 2 <= slate.max_entries;
}

function writeMatch(tx: Transaction, id: string, slate: SportsLabSlate, a: Participant, b: Participant, now: number, wager?: string): Match {
  const base = Math.random() < 0.5 ? [a, b] : [b, a];
  const order = Array.from({ length: slate.tiers.length }, (_, index) =>
    index % 2 === 0 ? base : [...base].reverse()).flat().map(person => person.id);
  const first = order[0];
  const system = b.is_system ? b.id : undefined;
  const due = turnDue(now, Date.parse(slate.start_time), first === system);
  const started = new Date(now).toISOString();
  const draft = { order, round: 1, on_the_clock: first, current_pick: 0, last_pick_time: started, next_pick_time: due };
  for (const [self, opponent] of [[a, b], [b, a]]) {
    const ref = firestore.collection(Collections.USER_CONTESTS).doc(self.id);
    tx.set(ref, { contests: { [id]: {
      slate, stage: "draft", slate_id: slate.id, slate_name: slate.name,
      created_at: started, type: wager ? "challenge" : "public", wager: wager || "Bragging Rights",
      draft: { ...draft, token: randomUUID() }, oppenent: { id: opponent.id, display_name: opponent.display_name, avatar: opponent.avatar },
      ...(system ? { bot_user_id: system } : {}),
    } } }, { merge: true });
  }
  tx.set(firestore.collection(Collections.ACTIVE_DRAFTS).doc(id), activeTurn([a.id, b.id], first, 0, due, slate.id));
  tx.update(firestore.collection(Collections.AVAILABLE_SLATES).doc(slate.id), { entry_count: slate.entry_count + 2 });
  return { id, first, due };
}

async function queue(match: Match | undefined) {
  if (!match) return;
  try {
    await enqueueDraftAutoPick(match.id, match.first, 0, match.due);
  } catch (error) {
    console.error("Could not queue first pick; maintenance will retry it", { contestId: match.id, error });
  }
}

export async function joinSportsLabPublic(userId: string, slateId: string): Promise<JoinResult> {
  const slates = firestore.collection(Collections.AVAILABLE_SLATES);
  const users = firestore.collection(Collections.USERS);
  const contests = firestore.collection(Collections.USER_CONTESTS);
  const lobby = firestore.collection(Collections.PUBLIC_LOBBY).doc(slateId);
  const result: JoinResult = await firestore.runTransaction(async tx => {
    const [slateDoc, waiting, self, selfContests] = await tx.getAll(slates.doc(slateId), lobby, users.doc(userId), contests.doc(userId));
    const data = slateDoc.data();
    const now = Date.now();
    if (!open(data, now)) return { noop: "This contest is no longer available." };
    if (!self.exists) return { noop: "Complete your profile before joining." };
    if (waiting.get("user_id") === userId) {
      return { added: true, contest_id: waiting.get("contest_id") as string };
    }
    if (hasEntry(selfContests.data(), slateId)) return { noop: "You already entered this slate." };
    if (!hasRoom(data)) return { noop: "This contest is full." };

    const rivalId: unknown = waiting.get("user_id");
    const pendingId: unknown = waiting.get("contest_id");
    if (waiting.exists && typeof rivalId === "string" && typeof pendingId === "string") {
      const [rival, rivalContests] = await tx.getAll(users.doc(rivalId), contests.doc(rivalId));
      const pending = asRecord(asRecord(rivalContests.data()?.contests)[pendingId]);
      if (rival.exists && pending.stage === "pending" && pending.slate_id === slateId
        && !hasEntry(rivalContests.data(), slateId, pendingId)) {
        const match = writeMatch(tx, pendingId, data, profile(userId, self.data()), profile(rivalId, rival.data()), now);
        tx.delete(lobby);
        return { game_created: true, contest_id: pendingId, match };
      }
    }

    const id = randomUUID();
    const createdAt = new Date(now).toISOString();
    tx.set(lobby, {
      source: sportsLabName, user_id: userId, slate_id: slateId, contest_id: id, created_at: createdAt,
      bot_at: new Date(now + BOT_WAIT_MS).toISOString(),
    });
    tx.set(contests.doc(userId), { contests: { [id]: {
      stage: "pending", slate_id: slateId, slate: data, slate_name: data.name, created_at: createdAt,
    } } }, { merge: true });
    return { added: true, contest_id: id };
  });
  await queue(result.match);
  const { match: _internal, ...publicResult } = result;
  return publicResult;
}

export async function fillSportsLabWaiting(slateId: string, now = Date.now()): Promise<boolean> {
  const lobby = firestore.collection(Collections.PUBLIC_LOBBY).doc(slateId);
  const slates = firestore.collection(Collections.AVAILABLE_SLATES);
  const randomProfile = systemProfiles[Math.floor(Math.random() * systemProfiles.length)];
  const match = await firestore.runTransaction(async tx => {
    const currentTime = Math.max(now, Date.now());
    const [slateDoc, waiting, botDoc] = await tx.getAll(slates.doc(slateId), lobby, firestore.collection(SYSTEM_USERS).doc(randomProfile.id));
    const data = slateDoc.data();
    const humanId: unknown = waiting.get("user_id");
    const id: unknown = waiting.get("contest_id");
    if (!open(data, currentTime) || !hasRoom(data) || !botDoc.exists || botDoc.get("is_system") !== true ||
      waiting.get("source") !== sportsLabName || !(Date.parse(waiting.get("bot_at")) <= currentTime) ||
      typeof humanId !== "string" || typeof id !== "string") return;
    const [human, contests] = await tx.getAll(
      firestore.collection(Collections.USERS).doc(humanId),
      firestore.collection(Collections.USER_CONTESTS).doc(humanId),
    );
    const pending = asRecord(asRecord(contests.data()?.contests)[id]);
    if (!human.exists || pending.stage !== "pending" || pending.slate_id !== slateId || hasEntry(contests.data(), slateId, id)) return;
    const bot = { ...profile(`${SYSTEM_SEAT_PREFIX}${id}`, botDoc.data()), is_system: true as const };
    const created = writeMatch(tx, id, data, profile(humanId, human.data()), bot, currentTime);
    tx.delete(lobby);
    return created;
  });
  await queue(match);
  return !!match;
}
