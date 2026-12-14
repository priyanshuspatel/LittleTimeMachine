export type AudioMimeType = "audio/webm" | "audio/ogg" | "audio/mp4" | "audio/wav" | "audio/mpeg";
export type AudioExtension = ".webm" | ".ogg" | ".m4a" | ".wav" | ".mp3";

export interface InspectedAudio {
  ok: true;
  mimeType: AudioMimeType;
  extension: AudioExtension;
  bytes: Buffer;
}

export interface RejectedAudio {
  ok: false;
  reason: "unknown";
}

const WEBM_EBML_HEADER = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
const IMAGE_ISOBMFF_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "mif1",
  "msf1",
  "avif",
  "avis",
]);

function isMp3SyncFrame(input: Buffer): boolean {
  if (input.length < 4 || input[0] !== 0xff) {
    return false;
  }
  const b1 = input[1];
  const hasSync = (b1 & 0xe0) === 0xe0;
  const validVersion = (b1 & 0x18) !== 0x08;
  const validLayer = (b1 & 0x06) !== 0x00;
  return hasSync && validVersion && validLayer;
}

/**
 * Identifies a voice recording from its container header bytes and refuses
 * payloads that do not match a supported browser audio format.
 */
export function inspectAudio(input: Buffer): InspectedAudio | RejectedAudio {
  if (input.length < 12) {
    return { ok: false, reason: "unknown" };
  }

  if (input.subarray(0, 4).equals(WEBM_EBML_HEADER)) {
    return { ok: true, mimeType: "audio/webm", extension: ".webm", bytes: input };
  }

  if (input.toString("ascii", 0, 4) === "OggS") {
    return { ok: true, mimeType: "audio/ogg", extension: ".ogg", bytes: input };
  }

  if (input.toString("ascii", 0, 4) === "RIFF" && input.toString("ascii", 8, 12) === "WAVE") {
    return { ok: true, mimeType: "audio/wav", extension: ".wav", bytes: input };
  }

  if (input.toString("ascii", 4, 8) === "ftyp") {
    const brand = input.toString("ascii", 8, 12).toLowerCase();
    if (!IMAGE_ISOBMFF_BRANDS.has(brand)) {
      return { ok: true, mimeType: "audio/mp4", extension: ".m4a", bytes: input };
    }
    return { ok: false, reason: "unknown" };
  }

  if (input.toString("ascii", 0, 3) === "ID3" || isMp3SyncFrame(input)) {
    return { ok: true, mimeType: "audio/mpeg", extension: ".mp3", bytes: input };
  }

  return { ok: false, reason: "unknown" };
}
