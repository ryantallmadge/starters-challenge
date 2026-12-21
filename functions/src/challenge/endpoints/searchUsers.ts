import { contestUser } from "../../utils/contestUser.js";
import { onRequest } from "firebase-functions/v2/https";
import { searchUsers } from "../lib/searchUsers.js";
import { returnJson } from "../../utils/returnJson.js";

export const searchUsersFn = onRequest(async (req, res) => {
  if (!(await contestUser(req, res))) return;
  const displayName = typeof req.query.display_name === "string" ? req.query.display_name.trim().slice(0, 40) : "";
  if (!displayName) { returnJson(res, []); return; }
  const result = await searchUsers(displayName);
  returnJson(res, result);
});
