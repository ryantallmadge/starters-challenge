import { contestUser } from "../../utils/contestUser.js";
import { onRequest } from "firebase-functions/v2/https";
import { joinPublicContestLogic } from "../lib/joinPublicContest.js";
import { returnJson } from "../../utils/returnJson.js";

export const joinPublicContestFn = onRequest(async (req, res) => {
  const userId = await contestUser(req, res);
  if (!userId) return;
  const slateId = req.query.slateId as string | undefined;
  const result = await joinPublicContestLogic(userId, slateId);
  returnJson(res, result);
});
