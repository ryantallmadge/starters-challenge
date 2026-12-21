import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { sportsLabSource, SPORTS_LAB_PROJECT } from "../sportsLab/source.js";
import { buildSportsLabSlates, easternDate, publishSportsLabSlates } from "../sportsLab/slates.js";
import { settleSportsLabSlates } from "../sportsLab/settlement.js";

async function main() {
  const [action = "preview", date = easternDate(new Date()), ...rest] = process.argv.slice(2);
  if (!["preview", "publish", "settle"].includes(action) || rest.length ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
    new Date(Date.parse(date)).toISOString().slice(0, 10) !== date) {
    throw new Error("Usage: npm run sports:slates -- preview|publish [YYYY-MM-DD], or npm run sports:slates -- settle");
  }

  if (action !== "preview") {
    const host = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host)) {
      throw new Error("Sports Lab CLI writes require a loopback Firestore emulator.");
    }
    process.env.FIRESTORE_EMULATOR_HOST = host;
  }

  const filename = process.env.SPORTS_LAB_CREDENTIALS || join(homedir(), "sports-lab.json");
  const key = JSON.parse(await readFile(filename, "utf8"));
  if (key.type !== "service_account" || key.project_id !== SPORTS_LAB_PROJECT ||
    key.token_uri !== "https://oauth2.googleapis.com/token") {
    throw new Error(`Use a Google service account key for ${SPORTS_LAB_PROJECT}.`);
  }
  const source = sportsLabSource(cert(key));
  if (action === "preview") {
    const slates = await buildSportsLabSlates(source, date);
    if (!slates.length) console.log(`No complete upcoming Sports Lab slates for ${date}.`);
    for (const slate of slates) {
      console.log(`${slate.id}: ${slate.game_count} games, ${Object.keys(slate.players).length} players, locks ${slate.start_time}`);
    }
    return;
  }

  const db = getFirestore(initializeApp({ projectId: "starters-challenge" }));
  const changed = action === "publish"
    ? await publishSportsLabSlates(db, source, [date])
    : await settleSportsLabSlates(db, source);
  console.log(changed.length ? changed.join("\n") : "No slates changed in the local emulator.");
}

main().catch((error: Error) => {
  console.error(`Sports Lab command failed: ${error instanceof SyntaxError ? "Invalid credential or response JSON." : error.message}`);
  process.exitCode = 1;
});
