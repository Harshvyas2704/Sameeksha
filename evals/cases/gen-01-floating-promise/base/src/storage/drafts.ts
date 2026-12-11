import { db } from "./db";

export async function saveDraft(note: string): Promise<void> {
  await db.put("draft", note);
}
