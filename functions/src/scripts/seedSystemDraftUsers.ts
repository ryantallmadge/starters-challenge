import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { seedSystemDraftUsers } from "../sportsLab/systemUsers.js";

async function main() {
  const host = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host)) {
    throw new Error("This command only seeds the loopback Firestore emulator.");
  }
  process.env.FIRESTORE_EMULATOR_HOST = host;
  const count = await seedSystemDraftUsers(getFirestore(initializeApp({ projectId: "starters-challenge" })));
  console.log(`Created ${count} system draft profiles in the emulator.`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
