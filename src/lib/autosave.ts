export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface SaveFnOptions {
  signal?: AbortSignal;
  keepalive?: boolean;
}

export interface AutosaveOptions<T> {
  debounceMs?: number;
  saveFn: (snapshot: T, options?: SaveFnOptions) => Promise<void>;
  onStatusChange?: (status: SaveStatus, errorMessage: string | null) => void;
}

export class AutosaveController<T> {
  private readonly debounceMs: number;
  private readonly saveFn: (snapshot: T, options?: SaveFnOptions) => Promise<void>;
  private readonly onStatusChange?: (
    status: SaveStatus,
    errorMessage: string | null
  ) => void;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  private activeDrainPromise: Promise<void> | null = null;
  private epoch = 0;
  private latestRevision = 0;
  private pendingSnapshot: { revision: number; data: T } | null = null;
  private lastFailedSnapshot: { revision: number; data: T } | null = null;
  private activeAbortController: AbortController | null = null;
  private status: SaveStatus = 'idle';

  constructor(options: AutosaveOptions<T>) {
    this.debounceMs = options.debounceMs ?? 600;
    this.saveFn = options.saveFn;
    this.onStatusChange = options.onStatusChange;
  }

  private setStatus(status: SaveStatus, errorMessage: string | null = null): void {
    this.status = status;
    this.onStatusChange?.(status, errorMessage);
  }

  getStatus(): SaveStatus {
    return this.status;
  }

  hasPendingWork(): boolean {
    return this.inFlight || this.pendingSnapshot !== null || this.timer !== null;
  }

  schedule(data: T): void {
    this.latestRevision += 1;
    this.pendingSnapshot = { revision: this.latestRevision, data };
    this.lastFailedSnapshot = null;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    if (this.inFlight) {
      return;
    }

    const scheduledEpoch = this.epoch;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.epoch === scheduledEpoch) {
        void this.startDrain(false);
      }
    }, this.debounceMs);
  }

  async flush(keepalive = false): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.activeDrainPromise) {
      await this.activeDrainPromise;
    }
    if (this.pendingSnapshot) {
      await this.startDrain(keepalive);
    }
  }

  async retry(): Promise<void> {
    if (this.activeDrainPromise) {
      await this.activeDrainPromise;
    }
    if (!this.pendingSnapshot && this.lastFailedSnapshot) {
      this.pendingSnapshot = this.lastFailedSnapshot;
      this.lastFailedSnapshot = null;
    }
    if (this.pendingSnapshot) {
      await this.startDrain(false);
    }
  }

  cancelAndReset(): void {
    this.epoch += 1;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    this.pendingSnapshot = null;
    this.lastFailedSnapshot = null;
    this.inFlight = false;
    this.activeDrainPromise = null;
    this.setStatus('idle', null);
  }

  private startDrain(keepalive: boolean): Promise<void> {
    if (this.activeDrainPromise) {
      return this.activeDrainPromise;
    }
    const promise = this.drain(keepalive).finally(() => {
      if (this.activeDrainPromise === promise) {
        this.activeDrainPromise = null;
      }
    });
    this.activeDrainPromise = promise;
    return promise;
  }

  private async drain(keepalive: boolean): Promise<void> {
    while (this.pendingSnapshot) {
      const currentEpoch = this.epoch;
      const batch = this.pendingSnapshot;
      this.pendingSnapshot = null;
      this.inFlight = true;
      this.setStatus('saving', null);

      const controller = new AbortController();
      this.activeAbortController = controller;

      try {
        await this.saveFn(batch.data, {
          signal: controller.signal,
          keepalive,
        });

        if (this.epoch !== currentEpoch) {
          return;
        }

        if (!this.pendingSnapshot) {
          this.setStatus('saved', null);
        }
      } catch (err: unknown) {
        if (this.epoch !== currentEpoch) {
          return;
        }

        const message =
          err instanceof Error ? err.message : 'Erro ao salvar alterações.';
        if (!this.pendingSnapshot) {
          this.lastFailedSnapshot = batch;
          this.setStatus('error', message);
          break;
        }
      } finally {
        if (this.activeAbortController === controller) {
          this.activeAbortController = null;
        }
        if (this.epoch === currentEpoch) {
          this.inFlight = false;
        }
      }
    }
  }
}
