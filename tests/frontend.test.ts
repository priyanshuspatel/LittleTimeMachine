import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { blobToDataUrl, buildMemoryFormData } from "../web/src/api";
import { SingleAudioCoordinator } from "../web/src/audioCoordinator";
import { handlePhotoInputChange, type PhotoFileInputLike } from "../web/src/photoInput";
import { loadWalks, persistWalks, STORAGE_KEY, type WalkMemory } from "../web/src/walkStorage";

/**
 * Minimal browser-like file input harness: a browser only dispatches `change`
 * when the chosen file path differs from the current `input.value`.
 */
class SimulatedFileInput implements PhotoFileInputLike {
  files: { readonly 0?: File; readonly length: number } | null = null;
  value = "";

  selectFile(file: File, fakePath: string, onChange: (input: PhotoFileInputLike) => void): boolean {
    if (this.value === fakePath) {
      return false;
    }
    this.files = { 0: file, length: 1 };
    this.value = fakePath;
    onChange(this);
    return true;
  }
}

describe("photo file input reset and format validation", () => {
  it("allows selecting the exact same image repeatedly", () => {
    const input = new SimulatedFileInput();
    const received: File[] = [];
    const sameFile = new File(["image-bytes"], "keepsake.jpg", { type: "image/jpeg" });
    const fakePath = "C:\\fakepath\\keepsake.jpg";

    const firstTriggered = input.selectFile(sameFile, fakePath, (el) => {
      handlePhotoInputChange(el, (file) => received.push(file));
    });
    assert.equal(firstTriggered, true);
    assert.equal(input.value, "");

    const secondTriggered = input.selectFile(sameFile, fakePath, (el) => {
      handlePhotoInputChange(el, (file) => received.push(file));
    });
    assert.equal(secondTriggered, true);
    assert.equal(input.value, "");
    assert.equal(received.length, 2);
    assert.equal(received[0], sameFile);
    assert.equal(received[1], sameFile);
  });

  it("ignores empty file selections and still clears input value", () => {
    const input: PhotoFileInputLike = {
      files: { length: 0 },
      value: "C:\\fakepath\\stale.jpg",
    };
    const received: File[] = [];

    const selected = handlePhotoInputChange(input, (file) => received.push(file));

    assert.equal(selected, null);
    assert.equal(received.length, 0);
    assert.equal(input.value, "");
  });

  it("resets input value even if onPhoto throws", () => {
    const file = new File(["image-bytes"], "keepsake.png", { type: "image/png" });
    const input: PhotoFileInputLike = {
      files: { 0: file, length: 1 },
      value: "C:\\fakepath\\keepsake.png",
    };

    assert.throws(
      () =>
        handlePhotoInputChange(input, () => {
          throw new Error("upload failed");
        }),
      /upload failed/,
    );
    assert.equal(input.value, "");
  });

  it("rejects HEIC/HEIF and unsupported image formats with an error message and resets input", () => {
    const heicFile = new File(["heic-bytes"], "IMG_001.HEIC", { type: "image/heic" });
    const gifFile = new File(["gif-bytes"], "anim.gif", { type: "image/gif" });
    const received: File[] = [];
    const errors: string[] = [];

    const heicInput: PhotoFileInputLike = {
      files: { 0: heicFile, length: 1 },
      value: "C:\\fakepath\\IMG_001.HEIC",
    };
    const heicResult = handlePhotoInputChange(
      heicInput,
      (file) => received.push(file),
      (msg) => errors.push(msg),
    );
    assert.equal(heicResult, null);
    assert.equal(heicInput.value, "");
    assert.match(errors[0] ?? "", /HEIC\/HEIF/i);

    const gifInput: PhotoFileInputLike = {
      files: { 0: gifFile, length: 1 },
      value: "C:\\fakepath\\anim.gif",
    };
    const gifResult = handlePhotoInputChange(
      gifInput,
      (file) => received.push(file),
      (msg) => errors.push(msg),
    );
    assert.equal(gifResult, null);
    assert.equal(gifInput.value, "");
    assert.match(errors[1] ?? "", /JPEG, PNG, or WebP/i);
    assert.equal(received.length, 0);
  });
});

describe("voice note upload and persistence", () => {
  it("includes recorded voice in FormData when provided", () => {
    const photo = new File(["png"], "keepsake.png", { type: "image/png" });
    const voice = new Blob(["webm-audio"], { type: "audio/webm" });

    const withVoice = buildMemoryFormData({
      photo,
      questText: "Walk to the oak.",
      experienceText: "Heard the wind.",
      voice,
    });
    const uploadedVoice = withVoice.get("voice");
    assert.ok(uploadedVoice instanceof File);
    assert.equal(uploadedVoice.name, "voice.webm");

    const withoutVoice = buildMemoryFormData({
      photo,
      questText: "Walk to the oak.",
      experienceText: "Heard the wind.",
      voice: null,
    });
    assert.equal(withoutVoice.get("voice"), null);
  });

  it("encodes a voice blob as a persistent data URL", async () => {
    const voice = new Blob(["abc"], { type: "audio/webm" });
    const encoded = await blobToDataUrl(voice);
    assert.equal(encoded, "data:audio/webm;base64,YWJj");
  });

  it("preserves persistent voiceUrl across persistWalks and loadWalks while dropping blob URLs", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    const walks: WalkMemory[] = [
      {
        id: "1",
        photoUrl: "/media/photos/11111111-1111-4111-8111-111111111111.png",
        experienceText: "Server voice",
        reflectionText: "Reflected",
        reflectionAudioUrl: "/media/tts/aa.mp3",
        voiceUrl: "/media/voices/22222222-2222-4222-8222-222222222222.webm",
        locationLabel: "Park",
        timestamp: "2026-10-13T12:00:00.000Z",
      },
      {
        id: "2",
        photoUrl: "/media/photos/33333333-3333-4333-8333-333333333333.png",
        experienceText: "Demo data URL voice",
        reflectionText: "Reflected",
        reflectionAudioUrl: "",
        voiceUrl: "data:audio/webm;base64,YWJj",
        locationLabel: "Creek",
        timestamp: "2026-10-13T12:01:00.000Z",
      },
      {
        id: "3",
        photoUrl: "/media/photos/44444444-4444-4444-8444-444444444444.png",
        experienceText: "Stale blob voice",
        reflectionText: "Reflected",
        reflectionAudioUrl: "blob:https://example.test/old-tts",
        voiceUrl: "blob:https://example.test/old-voice",
        locationLabel: "Hill",
        timestamp: "2026-10-13T12:02:00.000Z",
      },
    ];

    persistWalks(walks, storage);
    assert.ok(store.has(STORAGE_KEY));

    const reloaded = loadWalks(storage);
    assert.equal(reloaded.length, 3);
    assert.equal(reloaded[0].voiceUrl, "/media/voices/22222222-2222-4222-8222-222222222222.webm");
    assert.equal(reloaded[1].voiceUrl, "data:audio/webm;base64,YWJj");
    assert.equal(reloaded[2].voiceUrl, null);
    assert.equal(reloaded[2].reflectionAudioUrl, "");
  });
});

describe("SingleAudioCoordinator", () => {
  it("stops the previously active clip when another clip starts playing", () => {
    const coordinator = new SingleAudioCoordinator();
    let firstStopped = 0;
    let secondStopped = 0;
    const first = { stop: () => { firstStopped += 1; } };
    const second = { stop: () => { secondStopped += 1; } };

    coordinator.activate(first);
    assert.equal(coordinator.getActive(), first);
    assert.equal(firstStopped, 0);

    coordinator.activate(second);
    assert.equal(firstStopped, 1);
    assert.equal(secondStopped, 0);
    assert.equal(coordinator.getActive(), second);

    coordinator.deactivate(first);
    assert.equal(coordinator.getActive(), second);

    coordinator.deactivate(second);
    assert.equal(coordinator.getActive(), null);
  });
});

describe("web App.tsx bug regressions", () => {
  const appSource = fs.readFileSync(
    path.resolve(import.meta.dirname, "../web/src/App.tsx"),
    "utf8",
  );

  it("wires the camera file input to handlePhotoInputChange and excludes HEIC from accept", () => {
    assert.match(appSource, /handlePhotoInputChange\(event\.currentTarget,\s*onPhoto,\s*onError\)/);
    assert.match(appSource, /accept=\{SUPPORTED_IMAGE_ACCEPT\}/);
    assert.doesNotMatch(appSource, /heic|heif/i);
  });

  it("uses a responsive memory grid instead of a fixed 3-column layout", () => {
    assert.doesNotMatch(appSource, /className="[^"]*(?:^|\s)grid-cols-3(?:\s|")/);
    assert.match(appSource, /\bgrid-cols-1\b/);
    assert.match(appSource, /\bmin-\[400px\]:grid-cols-2\b/);
    assert.match(appSource, /\bmd:grid-cols-3\b/);
    assert.match(appSource, /\boverflow-y-auto\b/);
  });

  it("handles audio element errors and coordinates single active playback", () => {
    assert.match(appSource, /sharedAudioCoordinator\.activate/);
    assert.match(appSource, /onError=\{\(\) =>/);
  });
});
