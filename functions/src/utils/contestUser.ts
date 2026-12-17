import type { Request, Response } from "express";
import { auth } from "../admin.js";
import { returnJson } from "./returnJson.js";

export async function contestUser(req: Request, res: Response): Promise<string | null> {
  const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (token) {
    try {
      const { uid } = await auth.verifyIdToken(token);
      if (uid !== req.query.userId) {
        returnJson(res, { error: "Account mismatch" }, 403);
        return null;
      }
      return uid;
    } catch {
      // Missing, invalid and expired credentials all require signing in again.
    }
  }
  returnJson(res, { error: "Sign in to join a contest" }, 401);
  return null;
}
