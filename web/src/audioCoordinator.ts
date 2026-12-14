export interface AudioPlaybackHandle {
  stop: () => void;
}

/**
 * Ensures at most one audio clip or narration session plays at a time.
 * Starting a new clip stops whichever clip was previously active.
 */
export class SingleAudioCoordinator {
  private active: AudioPlaybackHandle | null = null;

  activate(next: AudioPlaybackHandle): void {
    if (this.active && this.active !== next) {
      this.active.stop();
    }
    this.active = next;
  }

  deactivate(handle: AudioPlaybackHandle): void {
    if (this.active === handle) {
      this.active = null;
    }
  }

  getActive(): AudioPlaybackHandle | null {
    return this.active;
  }
}

export const sharedAudioCoordinator = new SingleAudioCoordinator();
