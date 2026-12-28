export interface DiscardPrompt<T> {
  readonly owner: T;
  readonly recordingId: number;
  readonly elapsedSeconds: number;
  readonly respond: (discard: boolean) => void;
}

/** Only explicit user actions pass through this guard. Lifecycle cancellation stays synchronous. */
export class RecordingDiscard<T> {
  private nextId = 0;
  private prompt: DiscardPrompt<T> | null = null;
  private readonly listeners = new Set<() => void>();
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  readonly read = () => this.prompt;
  private publish(value: DiscardPrompt<T> | null) {
    this.prompt = value;
    for (const listener of this.listeners) listener();
  }
  begin() {
    return ++this.nextId;
  }
  end(recordingId: number) {
    if (this.prompt?.recordingId === recordingId) this.publish(null);
  }
  request(recordingId: number, elapsedMs: number, owner: T, discard: () => void) {
    if (this.prompt) return;
    if (elapsedMs < 10_000) {
      discard();
      return;
    }
    const prompt: DiscardPrompt<T> = {
      owner,
      recordingId,
      elapsedSeconds: Math.floor(elapsedMs / 1000),
      respond: (confirmed) => {
        if (this.prompt !== prompt) return;
        this.publish(null);
        if (confirmed) discard();
      },
    };
    this.publish(prompt);
  }
}
