import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineString } from "firebase-functions/params";
import { firestore } from "../admin.js";
import { sportsLabSource } from "./source.js";
import { nextDate, easternDate, publishSportsLabSlates } from "./slates.js";
import { settleSportsLabSlates } from "./settlement.js";

const runtimeServiceAccount = defineString("SPORTS_LAB_RUNTIME_SERVICE_ACCOUNT", {
  default: "sportslab-slates@starters-challenge.iam.gserviceaccount.com",
  description: "Starters runtime identity with read-only access to Sports Lab Firestore.",
});

const options = {
  timeZone: "America/New_York",
  timeoutSeconds: 300,
  maxInstances: 1,
  serviceAccount: runtimeServiceAccount,
};

export const publishSportsLabSlatesScheduled = onSchedule(
  { ...options, schedule: "*/30 * * * *" },
  async () => {
    const now = new Date();
    const date = easternDate(now);
    const published = await publishSportsLabSlates(firestore, sportsLabSource(), [date, nextDate(date)], now);
    console.info("Sports Lab slates published", published);
  },
);

export const settleSportsLabSlatesScheduled = onSchedule(
  { ...options, schedule: "*/15 * * * *" },
  async () => {
    const settled = await settleSportsLabSlates(firestore, sportsLabSource());
    console.info("Sports Lab slates settled", settled);
  },
);
