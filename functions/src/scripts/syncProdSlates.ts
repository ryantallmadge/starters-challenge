import { cert } from "firebase-admin/app";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const projectId = "starters-challenge";
const database = `projects/${projectId}/databases/(default)`;
const productionUrl = `https://firestore.googleapis.com/v1/${database}`;
const collections = ["AVAILABLE_SLATES", "SLATES"] as const;

interface SlateDocument {
  name: string;
  fields?: Record<string, unknown>;
}

interface DocumentPage {
  documents?: SlateDocument[];
  nextPageToken?: string;
}

function localEmulatorUrl(): string {
  const host = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\]):[0-9]+$/.test(host)) {
    throw new Error("FIRESTORE_EMULATOR_HOST must be a loopback address with an explicit port.");
  }
  return new URL(`http://${host}`).origin;
}

async function request<T>(url: string, token: string, operation: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
  } catch {
    throw new Error(`${operation} could not reach Firestore.`);
  }
  if (!response.ok) throw new Error(`${operation} failed (HTTP ${response.status}).`);
  return response.json() as Promise<T>;
}

async function readProductionToken(): Promise<string> {
  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS || join(homedir(), "starters-challenge.json");
  const json = JSON.parse(await readFile(path, "utf8"));
  if (json.type !== "service_account" || json.project_id !== projectId ||
    json.token_uri !== "https://oauth2.googleapis.com/token") {
    throw new Error(`Use a Google service account key for ${projectId}.`);
  }

  try {
    return (await cert(json).getAccessToken()).access_token;
  } catch {
    throw new Error("Could not authenticate to production Firestore with the supplied service account.");
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== "--dry-run")) {
    throw new Error("Usage: npm run sync:slates -- [--dry-run]");
  }
  const dryRun = args.includes("--dry-run");
  const emulatorUrl = localEmulatorUrl();
  const localUrl = `${emulatorUrl}/v1/${database}`;
  // The production OAuth token is only sent to Google's Firestore endpoint.
  // 'owner' is the emulator's local administrative token.
  if (!dryRun) {
    await request(`${localUrl}/documents/AVAILABLE_SLATES?pageSize=1`, "owner", "Local Firestore check");
  }

  const productionToken = await readProductionToken();
  let total = 0;
  for (const collection of collections) {
    let count = 0;
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({ pageSize: "25" });
      if (pageToken) params.set("pageToken", pageToken);
      const page = await request<DocumentPage>(
        `${productionUrl}/documents/${collection}?${params}`,
        productionToken,
        `Read production ${collection}`,
      );
      const documents = page.documents ?? [];
      // Eight documents fit below Firestore's 10 MiB request limit.
      for (let i = 0; !dryRun && i < documents.length; i += 8) {
        const writes = documents.slice(i, i + 8).map(doc => {
          if (!doc.name.startsWith(`${database}/documents/${collection}/`)) {
            throw new Error(`Unexpected document path in ${collection}.`);
          }
          // Transfer Firestore's encoded fields directly to preserve types and IDs.
          return { update: { name: doc.name, fields: doc.fields ?? {} } };
        });
        await request(`${localUrl}/documents:commit`, "owner", `Write local ${collection}`, { writes });
      }
      count += documents.length;
      pageToken = page.nextPageToken;
    } while (pageToken);

    console.log(`${collection}: ${count} ${dryRun ? "available in production" : "copied to the emulator"}`);
    total += count;
  }
  if (!total) console.log("Production has no slates to copy yet. Existing local data was retained.");
}

main().catch((error: Error) => {
  console.error(`Slate sync stopped: ${error instanceof SyntaxError ? "Invalid credential or Firestore response JSON." : error.message}`);
  process.exitCode = 1;
});
