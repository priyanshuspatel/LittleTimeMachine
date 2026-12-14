import { readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { inspectAudio, type AudioMimeType } from "../domain/audioInspection";
import { AppError } from "../errors";
import { voiceDir } from "../storage";

export interface AcceptedVoice {
  absolutePath: string;
  relativePath: string;
  mimeType: AudioMimeType;
  bytes: number;
}

const GENERATED_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(webm|ogg|m4a|wav|mp3)$/i;

/**
 * Validates and stores an optional spoken voice note under a server-generated name.
 */
export async function acceptUploadedVoice(
  file: Express.Multer.File | undefined,
  createId: () => string,
): Promise<AcceptedVoice | undefined> {
  if (!file) {
    return undefined;
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new AppError(413, "VOICE_TOO_LARGE", "Voice note must be 10 MB or smaller");
  }

  let raw: Buffer;
  try {
    raw = await readFile(file.path);
  } catch {
    throw new AppError(400, "VOICE_UNREADABLE", "The uploaded voice note could not be read");
  }

  const inspected = inspectAudio(raw);
  if (!inspected.ok) {
    throw new AppError(
      415,
      "UNSUPPORTED_VOICE",
      "Voice note must be a WebM, Ogg, MP4/M4A, WAV, or MP3 recording",
    );
  }

  const filename = `${createId()}${inspected.extension}`;
  if (!GENERATED_NAME.test(filename)) {
    throw new AppError(500, "VOICE_NAME", "Could not assign a safe voice note name", false);
  }

  const absolutePath = path.join(voiceDir(), filename);
  try {
    await writeFile(absolutePath, inspected.bytes);
  } catch {
    await unlink(absolutePath).catch(() => undefined);
    throw new AppError(500, "VOICE_STORE", "Could not store the voice note", false);
  }

  if (path.resolve(absolutePath) !== path.resolve(file.path)) {
    await unlink(file.path).catch(() => undefined);
  }

  return {
    absolutePath,
    relativePath: `voices/${filename}`,
    mimeType: inspected.mimeType,
    bytes: inspected.bytes.length,
  };
}
