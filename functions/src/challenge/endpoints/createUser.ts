import { onRequest } from "firebase-functions/v2/https";
import { firestore, Collections } from "../../admin.js";
import { contestUser } from "../../utils/contestUser.js";
import { returnJson } from "../../utils/returnJson.js";

const signupBonus = 100;

export const createUserUrlFn = onRequest(async (req, res) => {
  const id = await contestUser(req, res, req.query.id);
  if (!id) return;
  const name = typeof req.query.display_name === "string" ? req.query.display_name.trim().slice(0, 40) : "";
  const email = typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";
  if (!name || !email) {
    returnJson(res, { error: "Missing required fields" }, 400);
    return;
  }

  const user = firestore.collection(Collections.USERS).doc(id);
  const entry = user.collection(Collections.COIN_LEDGER).doc("signup_bonus");
  await firestore.runTransaction(async tx => {
    const [profile, ledger] = await tx.getAll(user, entry);
    if (ledger.exists || typeof profile.get("coins") === "number") return;
    const now = new Date();
    tx.set(user, {
      id, display_name: name, email,
      avatar: profile.get("avatar") ?? "coach",
      avatar_picked: profile.get("avatar_picked") ?? false,
      coins: signupBonus, unlocked_avatars: ["coach", "rookie", "fanguy", "fangirl"],
      created_at: profile.get("created_at") ?? now.getTime(),
    }, { merge: true });
    tx.create(entry, { id: entry.id, type: "signup_bonus", amount: signupBonus, balance_after: signupBonus, created_at: now.toISOString() });
  });
  returnJson(res, { success: true });
});
