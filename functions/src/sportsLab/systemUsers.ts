import type { Firestore } from "firebase-admin/firestore";

export const SYSTEM_SEAT_PREFIX = "system-draft-";
export const SYSTEM_USERS = "SYSTEM_DRAFT_USERS";

export interface SystemDraftUser {
  id: string;
  display_name: string;
  avatar: string;
  is_system: true;
}

export const systemProfiles: SystemDraftUser[] = [
  { id: "coach", display_name: "Jordan Mills", avatar: "coach", is_system: true },
  { id: "scout", display_name: "Casey Brooks", avatar: "analyst", is_system: true },
  { id: "rookie", display_name: "Drew Bennett", avatar: "rookie", is_system: true },
  { id: "ref", display_name: "Sam Rivera", avatar: "referee", is_system: true },
  { id: "captain", display_name: "Taylor Reed", avatar: "point_guard", is_system: true },
  { id: "host", display_name: "Morgan Ellis", avatar: "hostbot", is_system: true },
];

export async function seedSystemDraftUsers(db: Firestore): Promise<number> {
  return db.runTransaction(async tx => {
    const refs = systemProfiles.map(profile => db.collection(SYSTEM_USERS).doc(profile.id));
    const existing = await tx.getAll(...refs);
    let created = 0;
    for (const [i, doc] of existing.entries()) {
      if (doc.exists) continue;
      tx.create(doc.ref, systemProfiles[i]);
      created++;
    }
    return created;
  });
}
