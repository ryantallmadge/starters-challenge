import { contestUser } from "../../utils/contestUser.js";
import { onRequest } from "firebase-functions/v2/https";
import { updateChallenge } from "../lib/updateChallenge.js";
import { returnJson } from "../../utils/returnJson.js";

export const updateChallengeFn = onRequest(async (req, res) => {
  const userId = await contestUser(req, res);
  if (!userId) return;
  const opponentId = req.query.oppenentId as string;
  const action = req.query.action as string;
  const result = await updateChallenge(userId, opponentId, action);
  returnJson(res, result);
});
