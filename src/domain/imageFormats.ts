export const SUPPORTED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type ImageMimeType = (typeof SUPPORTED_IMAGE_MIME_TYPES)[number];

export const SUPPORTED_IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;

export const SUPPORTED_IMAGE_ACCEPT = SUPPORTED_IMAGE_MIME_TYPES.join(",");

const ACCEPTED_MIME_ALIASES = new Set<string>([...SUPPORTED_IMAGE_MIME_TYPES, "image/jpg"]);
const HEIF_MIME_TYPES = new Set<string>(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);
const HEIF_EXTENSIONS = new Set<string>([".heic", ".heif"]);

export type ImageFormatValidation =
  | { ok: true }
  | { ok: false; reason: "heic" | "unsupported"; message: string };

function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

/**
 * Validates a user-selected image file's MIME type and extension against the
 * formats accepted by the backend (`image/jpeg`, `image/png`, `image/webp`).
 */
export function validateImageFileMeta(file: { name: string; type: string }): ImageFormatValidation {
  const mime = file.type.trim().toLowerCase();
  const ext = fileExtension(file.name);

  if (HEIF_MIME_TYPES.has(mime) || HEIF_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      reason: "heic",
      message: "HEIC/HEIF photos are not supported. Please convert or choose a JPEG, PNG, or WebP image.",
    };
  }

  if (mime) {
    if (!ACCEPTED_MIME_ALIASES.has(mime)) {
      return {
        ok: false,
        reason: "unsupported",
        message: "Unsupported image format. Please choose a JPEG, PNG, or WebP image.",
      };
    }
    return { ok: true };
  }

  if (!SUPPORTED_IMAGE_EXTENSIONS.includes(ext as (typeof SUPPORTED_IMAGE_EXTENSIONS)[number])) {
    return {
      ok: false,
      reason: "unsupported",
      message: "Unsupported image format. Please choose a JPEG, PNG, or WebP image.",
    };
  }

  return { ok: true };
}
