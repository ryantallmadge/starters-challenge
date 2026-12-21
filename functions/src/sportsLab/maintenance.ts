import { FieldValue } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { Collections, firestore } from "../admin.js";
import { autoPickSportsLab } from "./draft.js";
import { fillSportsLabWaiting } from "./matchmaking.js";
import { seedSystemDraftUsers } from "./systemUsers.js";

let seedPromise: Promise<number> | undefined;

export async function runSportsLabDraftMaintenance() {
  if (!seedPromise) seedPromise = seedSystemDraftUsers(firestore).catch(error => {
    seedPromise = undefined;
    throw error;
  });
  await seedPromise;

  const now = Date.now();
  const stamp = new Date(now).toISOString();
  const [waiting, late] = await Promise.all([
    firestore.collection(Collections.PUBLIC_LOBBY).where("bot_at", "<=", stamp).limit(100).get(),
    firestore.collection(Collections.ACTIVE_DRAFTS).where("auto_pick_at", "<=", stamp).limit(100).get(),
  ]);

  const jobs = [
    ...waiting.docs.map(doc => () => fillSportsLabWaiting(doc.id, now)),
    ...late.docs.map(doc => async () => {
      const user = doc.get("on_the_clock");
      const pick = doc.get("expected_pick");
      if (typeof user !== "string" || !Number.isSafeInteger(pick)) return false;
      const result = await autoPickSportsLab(user, doc.id, pick);
      if (result.noop === "Draft time has ended") {
        await firestore.runTransaction(async tx => {
          const current = await tx.get(doc.ref);
          if (current.get("expected_pick") === pick) {
            tx.update(doc.ref, { auto_pick_at: FieldValue.delete() });
          }
        });
      }
      return result.pick_made === true;
    }),
  ];

  let completed = 0;
  const errors: unknown[] = [];
  for (let i = 0; i < jobs.length; i += 8) {
    const outcomes = await Promise.allSettled(jobs.slice(i, i + 8).map(job => job()));
    for (const outcome of outcomes) {
      if (outcome.status === "rejected") errors.push(outcome.reason);
      else if (outcome.value) completed++;
    }
  }
  if (completed) console.info("Sports Lab matchmaking and draft maintenance", { completed });
  if (errors.length) throw new AggregateError(errors, "Some queued drafts could not be advanced");
}

export const maintainSportsLabDraftsScheduled = onSchedule(
  { schedule: "* * * * *", timeZone: "America/New_York", timeoutSeconds: 60, maxInstances: 1 },
  runSportsLabDraftMaintenance,
);
