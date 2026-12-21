import { applicationDefault, type Credential } from "firebase-admin/app";

export const SPORTS_LAB_PROJECT = "sportslab-e9454";

export type SourceRecord = Record<string, unknown>;
export type SourceDocument = SourceRecord & { documentId: string };

export interface SportsLabSource {
  gamesOn(date: string): Promise<SourceDocument[]>;
  getDocuments(collection: "games" | "projections" | "box_scores", ids: string[]): Promise<SourceDocument[]>;
  footballRoster(): Promise<SourceDocument[]>;
}

type FirestoreValue = {
  nullValue?: null;
  booleanValue?: boolean;
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
};

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

function fromFields(fields: Record<string, FirestoreValue> = {}): SourceRecord {
  return Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, fromValue(field)]));
}

function fromValue(field: FirestoreValue): unknown {
  if (field.arrayValue) return (field.arrayValue.values ?? []).map(fromValue);
  if (field.mapValue) return fromFields(field.mapValue.fields);
  if (field.integerValue !== undefined) return Number(field.integerValue);
  return field.stringValue ?? field.timestampValue ?? field.doubleValue ?? field.booleanValue ?? null;
}

function fromDocument(doc: FirestoreDocument): SourceDocument {
  return { ...fromFields(doc.fields), documentId: doc.name.slice(doc.name.lastIndexOf("/") + 1) };
}

export function sportsLabSource(credential: Credential = applicationDefault()): SportsLabSource {
  const root = `projects/${SPORTS_LAB_PROJECT}/databases/(default)/documents`;
  let access: { access_token: string; expiresAt: number } | undefined;

  async function read<T>(method: "runQuery" | "batchGet", data: object): Promise<T> {
    if (!access || Date.now() >= access.expiresAt) {
      const token = await credential.getAccessToken();
      access = { access_token: token.access_token, expiresAt: Date.now() + Math.max(0, token.expires_in - 60) * 1000 };
    }
    const response = await fetch(`https://firestore.googleapis.com/v1/${root}:${method}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify(data),
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`Sports Lab ${method} failed (HTTP ${response.status}).`);
    return response.json() as Promise<T>;
  }

  const field = (fieldPath: string, op: string, stringValue: string) => ({
    fieldFilter: { field: { fieldPath }, op, value: { stringValue } },
  });

  async function query(collectionId: string, where: object, fields: string[]): Promise<SourceDocument[]> {
    const rows = await read<Array<{ document?: FirestoreDocument }>>("runQuery", {
      structuredQuery: { from: [{ collectionId }], where, select: { fields: fields.map(fieldPath => ({ fieldPath })) } },
    });
    return rows.flatMap(row => row.document ? [fromDocument(row.document)] : []);
  }

  return {
    async gamesOn(date) {
      const fields = ["sport", "tip", "gametime", "gameday", "played", "home", "away", "home_team", "away_team"];
      const results = await Promise.all([
        query("games", field("date", "EQUAL", date), fields),
        query("games", field("gameday", "EQUAL", date), fields),
        query("games", {
          compositeFilter: { op: "AND", filters: [
            field("tip", "GREATER_THAN_OR_EQUAL", `${date}T00:00:00`),
            field("tip", "LESS_THAN_OR_EQUAL", `${date}T23:59:59.999`),
          ] },
        }, fields),
      ]);
      return [...new Map(results.flat().map(doc => [doc.documentId, doc])).values()];
    },
    async getDocuments(collection, ids) {
      const documents: SourceDocument[] = [];
      const mask = collection === "games" ? { fieldPaths: ["played"] } : undefined;
      for (let start = 0; start < ids.length; start += 25) {
        const found = await read<Array<{ found?: FirestoreDocument }>>("batchGet", {
          documents: ids.slice(start, start + 25).map(id => `${root}/${collection}/${id}`),
          ...(mask ? { mask } : {}),
        });
        documents.push(...found.flatMap(row => row.found ? [fromDocument(row.found)] : []));
      }
      return documents;
    },
    footballRoster() {
      return query("players", field("sport", "EQUAL", "nfl"), ["player_id", "name", "team"]);
    },
  };
}
