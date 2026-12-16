/**
 * Bounded byte buffering for the VNC relay handshake.
 *
 * The relay only needs a small amount of data before both RFB handshakes
 * complete. A peer that floods this phase must not be able to grow server
 * memory without bound.
 */
export const VNC_HANDSHAKE_BUFFER_LIMIT = 8 * 1024 * 1024;
export const VNC_CLIENT_MESSAGE_BUFFER_LIMIT = 1024 * 1024;
export const VNC_FORWARD_BUFFER_LIMIT = 8 * 1024 * 1024;

export function exceedsBufferedLimit(bufferedBytes: number, incomingBytes: number, limit = VNC_FORWARD_BUFFER_LIMIT): boolean {
  return !Number.isSafeInteger(bufferedBytes) || !Number.isSafeInteger(incomingBytes) ||
    bufferedBytes < 0 || incomingBytes < 0 || bufferedBytes + incomingBytes > limit;
}

export class ByteQueue {
  private buf = Buffer.alloc(0);
  private waiters: { n: number; resolve: (b: Buffer) => void; reject: (e: Error) => void }[] = [];
  private closed: Error | null = null;

  constructor(private readonly maxBytes = VNC_HANDSHAKE_BUFFER_LIMIT) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Invalid VNC byte queue limit');
  }

  push(b: Buffer): boolean {
    if (this.closed) return false;
    if (this.buf.length + b.length > this.maxBytes) {
      this.close(new Error(`VNC handshake buffer exceeded ${this.maxBytes} bytes`));
      return false;
    }
    if (b.length) this.buf = this.buf.length ? Buffer.concat([this.buf, b]) : Buffer.from(b);
    this.drain();
    return true;
  }

  close(e: Error) {
    if (this.closed) return;
    this.closed = e;
    this.buf = Buffer.alloc(0);
    for (const w of this.waiters) w.reject(e);
    this.waiters = [];
  }

  read(n: number): Promise<Buffer> {
    if (!Number.isSafeInteger(n) || n < 0 || n > this.maxBytes) {
      return Promise.reject(new Error('Invalid VNC byte queue read length'));
    }
    return new Promise((resolve, reject) => {
      if (this.closed) return reject(this.closed!);
      this.waiters.push({ n, resolve, reject });
      this.drain();
    });
  }

  takeAll(): Buffer {
    const b = this.buf;
    this.buf = Buffer.alloc(0);
    return b;
  }

  private drain() {
    while (this.waiters.length && this.buf.length >= this.waiters[0].n) {
      const w = this.waiters.shift()!;
      const out = this.buf.subarray(0, w.n);
      this.buf = this.buf.subarray(w.n);
      w.resolve(Buffer.from(out));
    }
  }
}

/** Filters client->server RFB messages and fails closed on oversized fragments. */
export class WatchFilter {
  private pending = Buffer.alloc(0);
  failed = false;

  constructor(private readonly maxBytes = VNC_CLIENT_MESSAGE_BUFFER_LIMIT) {}

  feed(chunk: Buffer): Buffer {
    if (this.failed) return Buffer.alloc(0);
    if (this.pending.length + chunk.length > this.maxBytes) {
      this.pending = Buffer.alloc(0);
      this.failed = true;
      return Buffer.alloc(0);
    }
    this.pending = this.pending.length ? Buffer.concat([this.pending, chunk]) : Buffer.from(chunk);
    const out: Buffer[] = [];
    for (;;) {
      const b = this.pending;
      if (!b.length) break;
      const len = msgLength(b);
      if (len === -1) { this.pending = Buffer.alloc(0); this.failed = true; break; }
      if (len === 0 || b.length < len) break;
      const msg = b.subarray(0, len);
      const type = b[0];
      if (type !== 4 && type !== 5 && type !== 6) out.push(Buffer.from(msg));
      this.pending = b.subarray(len);
    }
    return Buffer.concat(out);
  }
}

/** Length of the client message at the head of b; 0 means incomplete, -1 unknown. */
function msgLength(b: Buffer): number {
  switch (b[0]) {
    case 0: return 20; // SetPixelFormat
    case 2: return b.length < 4 ? 0 : 4 + 4 * b.readUInt16BE(2); // SetEncodings
    case 3: return 10; // FramebufferUpdateRequest
    case 4: return 8; // KeyEvent
    case 5: return 6; // PointerEvent
    case 6: return b.length < 8 ? 0 : 8 + Math.abs(b.readInt32BE(4)); // ClientCutText
    case 150: return 10; // EnableContinuousUpdates
    case 248: return b.length < 9 ? 0 : 9 + b[8]; // ClientFence
    case 251: return b.length < 8 ? 0 : 8 + 16 * b[6]; // SetDesktopSize
    default: return -1;
  }
}
