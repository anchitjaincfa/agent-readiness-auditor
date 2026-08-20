import type { AuditError, AuditStreamEvent } from "@/types/audit";

export class NdjsonTerminalWriter {
  private terminal = false;
  private closed = false;

  constructor(private readonly enqueue: (line: string) => void, private readonly closeStream: () => void) {}

  write(event: AuditStreamEvent): boolean {
    if (this.closed) return false;
    if (this.terminal) throw new Error("NDJSON terminal invariant rejected an event after termination.");
    if (event.type === "result" || event.type === "error") this.terminal = true;
    try {
      this.enqueue(`${JSON.stringify(event)}\n`);
      return true;
    } catch {
      this.closed = true;
      return false;
    }
  }

  disconnect(): void {
    this.closed = true;
  }

  finish(fallback?: AuditError): void {
    if (this.closed) return;
    if (!this.terminal) {
      const written = this.write({
        type: "error",
        error: fallback ?? { code: "INTERNAL", message: "The audit ended without a terminal event.", recoverable: true },
      });
      if (!written) return;
    }
    this.closed = true;
    try {
      this.closeStream();
    } catch {
      // The consumer may have disconnected between the final enqueue and close.
    }
  }

  get hasTerminal(): boolean {
    return this.terminal;
  }

  get isWritable(): boolean {
    return !this.closed;
  }
}
