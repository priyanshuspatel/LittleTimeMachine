import type { MemoryCard } from "./api";

export interface WalkMemory extends MemoryCard {
  id: string;
  locationLabel: string | null;
  voiceUrl: string | null;
  title?: string;
}

export const STORAGE_KEY = "memoryquest.walks";

function sanitizePersistedUrl(url: unknown): string {
  if (typeof url !== "string" || url.startsWith("blob:")) {
    return "";
  }
  return url;
}

function sanitizePersistedVoiceUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url || url.startsWith("blob:")) {
    return null;
  }
  return url;
}

export function loadWalks(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): WalkMemory[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WalkMemory[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => typeof entry?.photoUrl === "string" && !entry.photoUrl.startsWith("blob:"))
      .map((entry) => ({
        ...entry,
        voiceUrl: sanitizePersistedVoiceUrl(entry.voiceUrl),
        reflectionAudioUrl: sanitizePersistedUrl(entry.reflectionAudioUrl),
      }));
  } catch {
    return [];
  }
}

export function persistWalks(
  walks: WalkMemory[],
  storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage,
): void {
  if (!storage) return;
  try {
    const stored = walks.map((entry) => ({
      ...entry,
      voiceUrl: sanitizePersistedVoiceUrl(entry.voiceUrl),
    }));
    storage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Private mode and a full disk both reject the write. The session list still updates.
  }
}
