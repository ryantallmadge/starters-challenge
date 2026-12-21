import type { Firestore } from "firebase-admin/firestore";
import type { Slate, SlatePlayer, SlateTier } from "../types.js";
import type { SourceDocument, SourceRecord, SportsLabSource } from "./source.js";

export const sportsLabName = "sportslab";
export const slateIdPrefix = "sportslab-";
export const sportsLabPickMs = 60_000;
const zone = "America/New_York";
const sports = ["nba", "nfl", "nhl"] as const;
export type Sport = typeof sports[number];

interface Round {
  field: string;
  projection: string;
  label: string;
  position?: string;
}

const rounds: Record<Sport, Round[]> = {
  nba: [
    { field: "pts", projection: "pred_pts", label: "Points" },
    { field: "reb", projection: "pred_reb", label: "Rebounds" },
    { field: "ast", projection: "pred_ast", label: "Assists" },
    { field: "fg3m", projection: "pred_fg3m", label: "Made threes" },
    { field: "stl", projection: "pred_stl", label: "Steals" },
    { field: "pts", projection: "pred_pts", label: "Points" },
  ],
  nfl: [
    { field: "passing_yards", projection: "passing_yards", label: "Passing yards", position: "QB" },
    { field: "rushing_yards", projection: "rushing_yards", label: "Rushing yards", position: "RB" },
    { field: "receiving_yards", projection: "receiving_yards", label: "Receiving yards", position: "WR" },
    { field: "receptions", projection: "receptions", label: "Receptions", position: "TE" },
    { field: "receptions", projection: "receptions", label: "Receptions", position: "WR" },
    { field: "receiving_yards", projection: "receiving_yards", label: "Receiving yards" },
  ],
  nhl: [
    { field: "points", projection: "points", label: "Points" },
    { field: "shots", projection: "shots", label: "Shots on goal" },
    { field: "assists", projection: "assists", label: "Assists" },
    { field: "points", projection: "points", label: "Points" },
    { field: "shots", projection: "shots", label: "Shots on goal" },
    { field: "assists", projection: "assists", label: "Assists" },
  ],
};

interface Game {
  id: string;
  start: string;
  matchup: string;
}
export interface SportsLabPlayer extends SlatePlayer {
  source_player_id: string;
  source_stat: string;
}

export interface SportsLabSlate extends Omit<Slate, "players"> {
  name: string;
  description: string;
  sport: Sport;
  status: "open" | "live" | "completed";
  source: typeof sportsLabName;
  source_date: string;
  source_game_ids: string[];
  start_time: string;
  settle_by: string;
  entry_count: number;
  max_entries: number;
  game_count: number;
  players: Record<string, SportsLabPlayer>;
}

const easternFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function easternParts(date: Date) {
  return Object.fromEntries(easternFormatter.formatToParts(date).map(part => [part.type, part.value]));
}

export function easternDate(now: Date): string {
  const p = easternParts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

export function nextDate(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
}

function easternInstant(value: string): string | undefined {
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value)) {
    const absolute = Date.parse(value);
    return Number.isFinite(absolute) ? new Date(absolute).toISOString() : undefined;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value)) return;
  const requested = Date.parse(`${value.length === 16 ? value + ":00" : value}Z`);
  if (!Number.isFinite(requested)) return;
  const displayed = (instant: number) => {
    const p = easternParts(new Date(instant));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
  };
  const seconds = Math.floor(requested / 1000) * 1000;
  let instant = requested;
  for (let i = 0; i < 2; i++) instant += seconds - displayed(instant);
  if (displayed(instant) === seconds) return new Date(instant).toISOString();
}

export function asRecord(value: unknown): SourceRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as SourceRecord : {};
}

export function playerRows(doc: SourceDocument | undefined): SourceRecord[] {
  return Array.isArray(doc?.players) ? doc.players.map(asRecord) : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function identity(value: unknown): string {
  return typeof value === "number" && Number.isSafeInteger(value) ? String(value) : text(value);
}

function playerKey(team: unknown, name: unknown): string {
  const clean = text(name).normalize("NFKD").toLowerCase().replace(/[^a-z0-9 ]/g, "")
    .trim().replace(/\s+(jr|sr|ii|iii|iv)$/, "").replace(/\s+/g, " ");
  return text(team).toUpperCase() && clean ? `${text(team).toUpperCase()}|${clean}` : "";
}

interface Candidate {
  input: SourceRecord;
  game: Game;
  playerId: string;
}

function footballIds(records: SourceDocument[]): Map<string, Set<string>> {
  const ids = new Map<string, Set<string>>();
  for (const record of records) {
    const key = playerKey(record.team, record.name);
    const id = identity(record.player_id);
    if (!key || !id) continue;
    const entries = ids.get(key) ?? new Set<string>();
    entries.add(id);
    ids.set(key, entries);
  }
  return ids;
}

function forecast(input: SourceRecord, round: Round, sport: Sport): number {
  const value = sport === "nba" ? input[round.projection] : asRecord(asRecord(input.projections)[round.projection]).mean;
  return typeof value === "number" && Number.isFinite(value) ? value : -1;
}

export async function buildSportsLabSlates(
  source: SportsLabSource,
  date: string,
  now = new Date(),
  alreadyPublished: ReadonlySet<string> = new Set(),
): Promise<SportsLabSlate[]> {
  const gameDocs = await source.gamesOn(date);
  const output: SportsLabSlate[] = [];

  for (const sport of sports) {
    const id = `${slateIdPrefix}${sport}-${date}`;
    if (alreadyPublished.has(id)) continue;
    const scheduled = gameDocs.filter(doc => doc.sport === sport && doc.documentId.startsWith(`${sport}_`));
    if (!scheduled.length || scheduled.some(doc => doc.played !== false)) continue;
    const games = scheduled.flatMap(doc => {
      const tip = sport === "nfl" ? `${date}T${text(doc.gametime)}` : text(doc.tip);
      const start = easternInstant(tip);
      const home = text(doc.home_team) || text(asRecord(doc.home).abbr) || text(doc.home);
      const away = text(doc.away_team) || text(asRecord(doc.away).abbr) || text(doc.away);
      return start && home && away ? [{ id: doc.documentId, start, matchup: `${away} @ ${home}` }] : [];
    }).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    if (games.length !== scheduled.length) continue;

    const start = games[0].start;
    const locksAt = new Date(Date.parse(start) - 5 * 60_000);
    if (locksAt <= now) continue;
    const projections = await source.getDocuments("projections", games.map(game => game.id));
    const projectedByGame = new Map(projections.map(doc => [doc.documentId, playerRows(doc)]));
    if (games.some(game => !projectedByGame.get(game.id)?.length)) continue;

    const football = sport === "nfl" ? footballIds(await source.footballRoster()) : undefined;
    const candidates: Candidate[] = games.flatMap(game => (projectedByGame.get(game.id) ?? []).flatMap(input => {
      if (!text(input.player)) return [];
      if (sport === "nba" && (input.status_code !== 0 || typeof input.min_pred !== "number" || input.min_pred < 14)) return [];
      if (sport === "nfl" && !["QB", "RB", "WR", "TE"].includes(text(input.position))) return [];
      const matches = football?.get(playerKey(input.team, input.player));
      const playerId = sport === "nfl"
        ? (matches?.size === 1 ? [...matches][0] : "")
        : identity(sport === "nba" ? input.person_id : input.player_id);
      return playerId ? [{ input, game, playerId }] : [];
    }));

    const players: Record<string, SportsLabPlayer> = {};
    const tiers: SlateTier[] = [];
    for (const round of rounds[sport]) {
      const ordered = candidates.filter(candidate => !round.position || candidate.input.position === round.position)
        .map(candidate => ({ candidate, projection: forecast(candidate.input, round, sport) }))
        .filter(candidate => candidate.projection > 0)
        .sort((a, b) => b.projection - a.projection || a.candidate.playerId.localeCompare(b.candidate.playerId));
      const selected: string[] = [];
      for (const { candidate, projection } of ordered) {
        const playerId = `${sport}_${candidate.playerId}`;
        if (players[playerId]) continue;
        players[playerId] = {
          id: playerId,
          name: text(candidate.input.player),
          sport, league: sport, type: "player", position: text(candidate.input.position),
          team_abrev: text(candidate.input.team),
          source_player_id: candidate.playerId,
          source_stat: round.field,
          key_stat: Math.round(projection * 10) / 10,
          score: 0, scored: false, picked: 0, tie_breaker: 0,
          game: {
            id: candidate.game.id, date: candidate.game.start, title: candidate.game.matchup,
            time: new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", timeZoneName: "short" })
              .format(new Date(candidate.game.start)),
          },
        };
        selected.push(playerId);
        if (selected.length === 4) break;
      }
      if (selected.length !== 4) break;
      tiers.push({
        type: sport, players: selected, question: `Most ${round.label.toLowerCase()}`, key_stat: round.label,
        scoring_system: { [round.field]: { key: round.field, name: round.label, score: 1 } },
      });
    }
    if (tiers.length !== 6) continue;

    const lastGame = Date.parse(games[games.length - 1].start);
    output.push({
      id, name: `${sport.toUpperCase()} Game Night`, sport, status: "open", source: sportsLabName,
      description: "Free head-to-head draft. Win the most rounds using real game stats.",
      source_date: date, source_game_ids: games.map(game => game.id), game_count: games.length,
      start, start_time: locksAt.toISOString(), end: new Date(lastGame + 6 * 3600_000).toISOString(),
      settle_by: new Date(lastGame + 48 * 3600_000).toISOString(),
      created_at: now.toISOString(), entry_cost: 0, payout: 0, single_entry: true,
      entry_count: 0, max_entries: 500, tiers, players,
    });
  }
  return output;
}

export async function publishSportsLabSlates(db: Firestore, source: SportsLabSource, dates: string[], now = new Date()) {
  const collection = db.collection("AVAILABLE_SLATES");
  const refs = dates.flatMap(date => sports.map(sport => collection.doc(`${slateIdPrefix}${sport}-${date}`)));
  const existing = new Set((await db.getAll(...refs)).filter(doc => doc.exists).map(doc => doc.id));
  const published: string[] = [];
  for (const date of dates) {
    const slates = await buildSportsLabSlates(source, date, now, existing);
    for (const slate of slates) {
      if (Date.parse(slate.start_time) <= now.getTime()) continue;
      try {
        await collection.doc(slate.id).create(slate);
        published.push(slate.id);
      } catch (error) {
        if ((error as { code?: unknown }).code !== 6) throw error;
      }
    }
  }
  return published;
}
