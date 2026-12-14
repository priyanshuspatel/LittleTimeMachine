import { validateImageFileMeta } from "../../src/domain/imageFormats";

export interface PhotoFileInputLike {
  files: { readonly 0?: File; readonly length: number } | null;
  value: string;
}

/**
 * Validates and forwards the first selected image file to `onPhoto`, reporting
 * unsupported formats via `onError`, and always clears `input.value` so
 * re-selecting the same image still triggers a browser `change` event.
 */
export function handlePhotoInputChange(
  input: PhotoFileInputLike,
  onPhoto: (file: File) => void,
  onError?: (message: string) => void,
): File | null {
  const file = input.files?.[0] ?? null;
  try {
    if (!file) {
      return null;
    }
    const validation = validateImageFileMeta(file);
    if (!validation.ok) {
      onError?.(validation.message);
      return null;
    }
    onPhoto(file);
    return file;
  } finally {
    input.value = "";
  }
}
