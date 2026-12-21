import { sportsLabPickMs, type SportsLabPlayer } from "./slates.js";

export const BOT_WAIT_MS = 5 * 60_000;

export function turnDue(now: number, slateLock: number, isSystem: boolean, random = Math.random): string {
  const delay = isSystem ? (5 + Math.floor(random() * 18)) * 1000 : sportsLabPickMs;
  return new Date(Math.min(slateLock, now + delay)).toISOString();
}

export function chooseAutomaticPick(
  available: SportsLabPlayer[], isSystem: boolean, random = Math.random,
): string | undefined {
  const ranked = [...available].sort((a, b) =>
    (Number(b.key_stat) || 0) - (Number(a.key_stat) || 0) || a.id.localeCompare(b.id));
  if (!isSystem) return ranked[0]?.id;

  const weights = [55, 27, 13, 5].slice(0, ranked.length);
  let roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (const [index, weight] of weights.entries()) {
    roll -= weight;
    if (roll < 0) return ranked[index].id;
  }
  return ranked[0]?.id;
}

export function activeTurn(users: string[], userId: string, expectedPick: number, due: string, slateId: string) {
  return { source: "sportslab", slate_id: slateId, users, on_the_clock: userId, expected_pick: expectedPick, auto_pick_at: due };
}
