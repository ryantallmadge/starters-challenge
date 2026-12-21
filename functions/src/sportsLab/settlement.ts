import { SYSTEM_SEAT_PREFIX } from "./systemUsers.js";
import { FieldPath, FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { asRecord, playerRows, sportsLabName, type SportsLabSlate } from "./slates.js";
import type { SourceDocument, SourceRecord, SportsLabSource } from "./source.js";

type Outcome = "complete" | "canceled";

export function scoreSportsLabSlate(
  slate: SportsLabSlate,
  games: SourceDocument[],
  boxes: SourceDocument[],
): SportsLabSlate | undefined {
  const finals = new Set(games.filter(game => game.played === true).map(game => game.documentId));
  const statsByGame = new Map(boxes.map(box => [
    box.documentId,
    new Map(playerRows(box).filter(row => typeof row.player_id === "string" || typeof row.player_id === "number")
      .map(row => [String(row.player_id), row])),
  ]));
  if (slate.source_game_ids.some(id => !finals.has(id) || !statsByGame.get(id)?.size)) return;

  const players: SportsLabSlate["players"] = {};
  for (const [id, player] of Object.entries(slate.players)) {
    const stats = statsByGame.get(player.game.id)?.get(player.source_player_id);
    // A player absent from the completed box score did not record a stat.
    const score = stats ? stats[player.source_stat] : 0;
    if (typeof score !== "number" || !Number.isFinite(score)) return;
    players[id] = {
      ...player, score, scored: true, game: { ...player.game, status: stats ? "Final" : "Did not play" },
    };
  }
  return { ...slate, players, status: "completed" };
}

function slateOf(contest: SourceRecord): SourceRecord {
  return asRecord(contest.slate);
}

function belongsTo(contest: SourceRecord, slate: SportsLabSlate) {
  return slateOf(contest).id === slate.id || contest.slate_id === slate.id;
}

function picksFor(contest: SourceRecord): Record<string, unknown> {
  return Array.isArray(contest.picks) ? Object.fromEntries(contest.picks.entries()) : asRecord(contest.picks);
}

function resultFor(slate: SportsLabSlate, user: SourceRecord, opponent: SourceRecord) {
  if (user.stage !== "live" || opponent.stage !== "live") return;
  const picks = picksFor(user);
  const opponentPicks = picksFor(opponent);
  let wins = 0;
  let losses = 0;
  for (const [index, tier] of slate.tiers.entries()) {
    const first = picks[index];
    const second = opponentPicks[index];
    if (typeof first !== "string" || typeof second !== "string" || first === second ||
      !tier.players.includes(first) || !tier.players.includes(second)) return;
    const a = slate.players[first];
    const b = slate.players[second];
    if (!a?.scored || !b?.scored) return;
    if (a.score > b.score) wins++;
    else if (a.score < b.score) losses++;
  }
  return { wins, losses };
}

async function finishContest(
  db: Firestore, slate: SportsLabSlate, outcome: Outcome, id: string, userId: string, opponentId?: string,
) {
  const user = db.collection("USER_CONTESTS").doc(userId);
  const opponent = opponentId && opponentId !== userId ? db.collection("USER_CONTESTS").doc(opponentId) : undefined;
  const draft = db.collection("ACTIVE_DRAFTS").doc(id);
  const users = db.collection("USERS");
  await db.runTransaction(async tx => {
    const [userDoc, opponentDoc] = await Promise.all([tx.get(user), opponent ? tx.get(opponent) : Promise.resolve(undefined)]);
    const first = asRecord(userDoc.get("contests")?.[id]);
    const second = asRecord(opponentDoc?.get("contests")?.[id]);
    const hasFirst = belongsTo(first, slate);
    const hasSecond = belongsTo(second, slate);
    if (!hasFirst && !hasSecond) return;
    // A pending entry has no opponent and can simply leave the lobby.
    const result = outcome === "complete" && hasFirst && hasSecond ? resultFor(slate, first, second) : undefined;

    function archive(
      ref: DocumentReference, data: SourceRecord, self: string, other: string | undefined,
      winCount: number, lossCount: number,
    ) {
      tx.update(ref, new FieldPath("contests", id), FieldValue.delete());
      if (data.stage === "pending") return;
      const oldPlayers = asRecord(slateOf(data).players);
      const players = Object.fromEntries(Object.entries(slate.players).map(([key, scored]) => [
        key, { ...asRecord(oldPlayers[key]), ...scored, picked: asRecord(oldPlayers[key]).picked ?? 0 },
      ]));
      const opponentData = asRecord(data.oppenent);
      const oldDraft = asRecord(data.draft);
      const timestamp = FieldValue.serverTimestamp();
      tx.set(users.doc(self).collection("CONTEST_ARCHIVES").doc(id), {
        created_at: timestamp, slate_id: slate.id, slate_name: slate.name, sport: slate.sport,
        slate: { ...slate, players }, entry_cost: 0, payout: 0,
        status: result ? (winCount === lossCount ? "draw" : "complete") : "canceled",
        user_won: !!result && winCount > lossCount,
        tiers_won: winCount, opponent_tiers_won: lossCount,
        picks: data.picks ?? {}, oppenent: {
          id: other ?? "", display_name: opponentData.display_name ?? "", avatar: opponentData.avatar ?? "",
          picks: opponentData.picks ?? {},
        },
        draft: { order: oldDraft.order ?? [] },
      });

      if (result && other && !other.startsWith(SYSTEM_SEAT_PREFIX) && winCount !== lossCount) {
        const record = users.doc(self).collection("RECORDS").doc(other);
        tx.set(record, {
          wins: FieldValue.increment(winCount > lossCount ? 1 : 0),
          losses: FieldValue.increment(winCount < lossCount ? 1 : 0),
        }, { merge: true });
      }
    }

    if (hasFirst) {
      if (userId.startsWith(SYSTEM_SEAT_PREFIX)) tx.delete(user);
      else archive(user, first, userId, opponentId, result?.wins ?? 0, result?.losses ?? 0);
    }
    if (hasSecond && opponent && opponentId) {
      if (opponentId.startsWith(SYSTEM_SEAT_PREFIX)) tx.delete(opponent);
      else archive(opponent, second, opponentId, userId, result?.losses ?? 0, result?.wins ?? 0);
    }
    tx.delete(draft);
  });
}

async function lockSlate(db: Firestore, ref: DocumentReference, slate: SportsLabSlate) {
  const lobby = db.collection("PUBLIC_LOBBY").doc(slate.id);
  await db.runTransaction(async tx => {
    const [current, waiting] = await Promise.all([tx.get(ref), tx.get(lobby)]);
    if (current.get("status") !== "open") return;
    const userId = waiting.get("user_id");
    const contestId = waiting.get("contest_id");
    if (typeof userId === "string" && userId && typeof contestId === "string" && contestId) {
      const user = db.collection("USER_CONTESTS").doc(userId);
      const pending = await tx.get(user);
      const contest = asRecord(pending.get("contests")?.[contestId]);
      if (contest.stage === "pending" && belongsTo(contest, slate)) {
        tx.update(user, new FieldPath("contests", contestId), FieldValue.delete());
      }
    }
    tx.update(ref, { status: "live" });
    if (waiting.exists) tx.delete(lobby);
  });
}

export async function settleSportsLabSlates(db: Firestore, source: SportsLabSource, now = new Date()) {
  const active = await db.collection("AVAILABLE_SLATES").where("status", "in", ["open", "live"]).get();
  const finished = new Map<string, { ref: DocumentReference; slate: SportsLabSlate; outcome: Outcome }>();
  for (const doc of active.docs) {
    if (doc.get("source") !== sportsLabName) continue;
    const slate = doc.data() as SportsLabSlate;
    if (!(Date.parse(slate.start_time) <= now.getTime())) continue;
    if (slate.status === "open") await lockSlate(db, doc.ref, slate);
    if (Date.parse(slate.start) > now.getTime()) continue;
    const [games, boxes] = await Promise.all([
      source.getDocuments("games", slate.source_game_ids),
      source.getDocuments("box_scores", slate.source_game_ids),
    ]);
    const scored = scoreSportsLabSlate(slate, games, boxes);
    if (scored) finished.set(doc.id, { ref: doc.ref, slate: scored, outcome: "complete" });
    else if (Date.parse(slate.settle_by) <= now.getTime()) {
      finished.set(doc.id, { ref: doc.ref, slate: { ...slate, status: "completed" }, outcome: "canceled" });
    }
  }
  if (!finished.size) return [];

  const seen = new Set<string>();
  const userContests = db.collection("USER_CONTESTS");
  const ordered = userContests.orderBy(FieldPath.documentId()).limit(100);
  let page = await ordered.get();
  while (!page.empty) {
    for (const snapshot of page.docs) {
      for (const [id, value] of Object.entries(asRecord(snapshot.get("contests")))) {
        const contest = asRecord(value);
        const slateId = slateOf(contest).id ?? contest.slate_id;
        const current = typeof slateId === "string" ? finished.get(slateId) : undefined;
        if (!current || seen.has(id)) continue;
        const opponentId = asRecord(contest.oppenent).id;
        await finishContest(db, current.slate, current.outcome, id, snapshot.id, typeof opponentId === "string" ? opponentId : undefined);
        seen.add(id);
      }
    }
    if (page.size < 100) break;
    page = await ordered.startAfter(page.docs[page.docs.length - 1]).get();
  }

  for (const entry of finished.values()) {
    await db.runTransaction(async tx => {
      const snapshot = await tx.get(entry.ref);
      if (snapshot.get("status") === "completed") return;
      const record = {
        ...entry.slate,
        entry_count: snapshot.get("entry_count") ?? entry.slate.entry_count,
        settlement_status: entry.outcome,
        settled_at: FieldValue.serverTimestamp(),
      };
      tx.set(entry.ref, record, { merge: true });
      tx.set(db.collection("ARCHIVE_SLATES").doc(entry.slate.id), record);
    });
  }
  return [...finished.keys()];
}
