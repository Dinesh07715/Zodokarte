import type { Logger } from '@nestjs/common';

/** Runs `work` every `seconds`, never twice at once in this process. Work must be safe on several instances. */
export class BackgroundJob {
  private timer?: NodeJS.Timeout;
  private isBusy = false;

  constructor(
    private readonly logger: Logger,
    private readonly seconds: number,
    private readonly work: () => Promise<void>,
  ) {}

  start(): void {
    this.timer = setInterval(() => void this.run(), this.seconds * 1000).unref();
  }
  stop(): void {
    clearInterval(this.timer);
  }
  private async run(): Promise<void> {
    if (this.isBusy) return;
    this.isBusy = true;
    try {
      await this.work();
    } catch (error) {
      this.logger.error(`Background work failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      this.isBusy = false;
    }
  }
}
