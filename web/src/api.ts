import { sameOriginMedia } from "../../src/domain/sameOriginMedia";

export { sameOriginMedia };

export interface QuestResponse {
  questText: string;
  audioUrl: string;
}

export interface MemoryCard {
  photoUrl: string;
  experienceText: string;
  reflectionText: string;
  reflectionAudioUrl: string;
  voiceUrl?: string | null;
  timestamp: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

interface ErrorBody {
  success: false;
  error: string;
  code: string;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ErrorBody;
    return body.error || `Request failed (${response.status})`;
  } catch {
    return `Request failed (${response.status})`;
  }
}

export function voiceFilename(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes("ogg")) return "voice.ogg";
  if (normalized.includes("mp4") || normalized.includes("m4a")) return "voice.m4a";
  if (normalized.includes("wav")) return "voice.wav";
  if (normalized.includes("mpeg") || normalized.includes("mp3")) return "voice.mp3";
  return "voice.webm";
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== "undefined") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          resolve(reader.result);
        } else {
          reject(new Error("Could not encode audio recording"));
        }
      };
      reader.onerror = () => reject(new Error("Could not encode audio recording"));
      reader.readAsDataURL(blob);
    });
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  const mime = blob.type || "audio/webm";
  return `data:${mime};base64,${btoa(binary)}`;
}

export function buildMemoryFormData(input: {
  photo: File;
  questText: string;
  experienceText: string;
  voice?: Blob | null;
}): FormData {
  const body = new FormData();
  body.append("photo", input.photo);
  body.append("questText", input.questText);
  body.append("experienceText", input.experienceText);
  if (input.voice) {
    body.append("voice", input.voice, voiceFilename(input.voice.type));
  }
  return body;
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const res = await fetch("/health", { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return false;
    const data = await res.json();
    return data.ok === true;
  } catch {
    return false;
  }
}

export async function generateQuest(options?: {
  questIntention?: string;
  userLocation?: string;
  previousMemories?: string[];
  forceDemo?: boolean;
}): Promise<QuestResponse> {
  const rawIntention = options?.questIntention?.trim() || options?.userLocation?.trim() || "An outdoor spot or keepsake reminding me of childhood";
  const intention = rawIntention.length < 3 ? `${rawIntention} nostalgia quest` : rawIntention;
  const fromTheirWords = `Return to ${intention} and let yourself pause where old memories still linger. Notice one small detail weathered by the years—its texture, its quiet stillness, or how time has touched it. Standing with it now, what voice, season of life, or younger version of yourself feels closest to your heart? Photograph it and write a few honest words for the archive.`;

  if (options?.forceDemo) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    return { questText: fromTheirWords, audioUrl: "" };
  }

  const response = await fetch("/api/quest/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      questIntention: intention,
      previousMemories: options?.previousMemories || undefined,
    }),
  });

  if (!response.ok) {
    throw new ApiError(await readError(response), response.status);
  }
  return (await response.json()) as QuestResponse;
}

export async function processMemory(input: {
  photo: File;
  questText: string;
  experienceText: string;
  voice?: Blob | null;
  forceDemo?: boolean;
}): Promise<MemoryCard> {
  if (input.forceDemo) {
    await new Promise((r) => setTimeout(r, 1200));
    const photoUrl = URL.createObjectURL(input.photo);
    const voiceUrl = input.voice ? await blobToDataUrl(input.voice) : null;
    return {
      photoUrl,
      experienceText: input.experienceText,
      reflectionText: `Under the open sky, you paused long enough to genuinely witness this corner of the world. What felt ordinary transformed into a lasting anchor against the rush of the digital day. This moment is now safely kept in your living archives.`,
      reflectionAudioUrl: "",
      voiceUrl,
      timestamp: new Date().toISOString(),
    };
  }

  const normalizedPhoto = await normalizePhotoForUpload(input.photo);
  const body = buildMemoryFormData({
    photo: normalizedPhoto,
    questText: input.questText,
    experienceText: input.experienceText,
    voice: input.voice,
  });

  const response = await fetch("/api/memory/process", { method: "POST", body });
  if (!response.ok) {
    throw new ApiError(await readError(response), response.status);
  }
  const payload = (await response.json()) as { success: true; memoryCard: MemoryCard };
  return payload.memoryCard;
}

/**
 * Redraws a photo the browser can already display into a complete baseline JPEG.
 * Phone pictures are often progressive, HEIC, or rotated only in EXIF. The seal
 * step stores the pixels, and the server drops EXIF, so the orientation has to be
 * baked in here. If the browser cannot decode the file, the original is sent on.
 */
function normalizePhotoForUpload(file: File): Promise<File> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const longest = Math.max(image.naturalWidth, image.naturalHeight);
      if (!longest) {
        resolve(file);
        return;
      }
      const scale = Math.min(1, 2560 / longest);
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) {
        resolve(file);
        return;
      }
      context.drawImage(image, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], "keepsake.jpg", { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.9,
      );
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    image.src = url;
  });
}
