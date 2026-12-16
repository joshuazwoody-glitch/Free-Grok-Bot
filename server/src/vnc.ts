import type { IncomingMessage, Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from './db.js';
import { env } from './env.js';
import { userFromCookieHeader } from './lib/auth.js';
import { vncAuthResponse } from './lib/des.js';
import { orgo } from './orgo.js';
import { localDesktopWebSocketUrl } from './local-desktop.js';
import { screenFor } from './computer.js';
import { viewerClosed, viewerOpened } from './idle.js';
import { isAllowedVncOrigin } from './vnc-origin.js';
import { ByteQueue, WatchFilter, exceedsBufferedLimit, VNC_FORWARD_BUFFER_LIMIT } from './vnc-buffer.js';

/**
 * VNC relay: browser <-> our server <-> Orgo websockify.
 * The server performs the RFB handshake upstream with the computer's VNC password
 * (which is root-equivalent and never reaches the browser), then offers the browser
 * an unauthenticated RFB session. In "watch" mode, client input messages
 * (KeyEvent, PointerEvent, ClientCutText) are dropped server-side.
 */

const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };

async function upstreamHandshake(q: ByteQueue, send: (b: Buffer) => void, password: string): Promise<Buffer> {
  await q.read(12); // server ProtocolVersion
  send(Buffer.from('RFB 003.008\n'));
  const n = (await q.read(1))[0];
  if (n === 0) {
    const len = (await q.read(4)).readUInt32BE();
    throw new Error(`VNC refused: ${(await q.read(len)).toString()}`);
  }
  const types = [...(await q.read(n))];
  const choice = types.includes(2) ? 2 : types.includes(1) ? 1 : -1;
  if (choice < 0) throw new Error(`Unsupported VNC security types: ${types.join(',')}`);
  send(Buffer.from([choice]));
  if (choice === 2) {
    const challenge = await q.read(16);
    send(vncAuthResponse(password, challenge));
  }
  const result = (await q.read(4)).readUInt32BE();
  if (result !== 0) {
    let reason = '';
    try { const len = (await q.read(4)).readUInt32BE(); reason = (await q.read(len)).toString(); } catch { /* none */ }
    throw new Error(`VNC auth failed ${reason}`);
  }
  send(Buffer.from([1])); // ClientInit: shared
  const head = await q.read(24); // w,h,pixfmt(16),nameLen
  const nameLen = head.readUInt32BE(20);
  const name = await q.read(nameLen);
  return Buffer.concat([head, name]);
}

async function browserHandshake(q: ByteQueue, send: (b: Buffer) => void, serverInit: Buffer) {
  send(Buffer.from('RFB 003.008\n'));
  await q.read(12);
  send(Buffer.from([1, 1])); // one security type: None
  await q.read(1);
  send(u32(0)); // SecurityResult OK
  await q.read(1); // ClientInit
  send(serverInit);
}

export function attachVncRelay(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024, handleProtocols: (protocols) => (protocols.has('binary') ? 'binary' : false) });

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const m = url.pathname.match(/^\/api\/bots\/([^/]+)\/screen$/);
    if (!m) return; // not ours
    // Browser WebSocket requests must carry an allowed Origin. Missing Origin is not trusted.
    if (!isAllowedVncOrigin(req.headers.origin, req.headers.host, env.trustedOrigins)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    // A malformed percent-encoded cookie must fail closed, not escape the upgrade handler.
    let user = null;
    try { user = userFromCookieHeader(req.headers.cookie); } catch { /* invalid cookie */ }
    const bot = user ? (db.prepare('SELECT * FROM bots WHERE id=? AND user_id=?').get(m[1], user.id) as any) : null;
    if (!user || !bot) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    const mode = url.searchParams.get('mode') === 'control' ? 'control' : 'watch';
    wss.handleUpgrade(req, socket, head, (client) => relay(client, user.id, bot.id, mode));
  });
}

async function relay(client: WebSocket, userId: string, botId: string, mode: 'watch' | 'control') {
  const fromClient = new ByteQueue();
  const fromUp = new ByteQueue();
  let upstream: WebSocket | null = null;
  let piping = false;
  const filter = new WatchFilter();
  const closeAll = (code = 1000, reason = '') => {
    try { client.close(code, reason.slice(0, 120)); } catch { /* */ }
    try { upstream?.close(); } catch { /* */ }
  };

  client.on('message', (data: Buffer) => {
    if (!piping) {
      if (!fromClient.push(Buffer.from(data))) closeAll(1009, 'VNC handshake buffer limit exceeded');
      return;
    }
    const fwd = mode === 'watch' ? filter.feed(Buffer.from(data)) : Buffer.from(data);
    if (filter.failed) { closeAll(1009, 'VNC client message buffer limit exceeded'); return; }
    if (fwd.length && upstream?.readyState === WebSocket.OPEN) {
      if (exceedsBufferedLimit(upstream.bufferedAmount, fwd.length, VNC_FORWARD_BUFFER_LIMIT)) {
        closeAll(1013, 'VNC relay backpressure limit exceeded');
        return;
      }
      upstream.send(fwd);
    }
  });
  client.on('close', () => { viewerClosed(userId, botId); fromClient.close(new Error('client closed')); try { upstream?.close(); } catch { /* */ } });
  viewerOpened(userId, botId); // keeps this Bot's isolated computer awake while someone is watching

  try {
    const target = await screenFor(userId, botId);
    let password: string;
    let upUrl: string;
    if (target.runtime === 'docker-sbx') {
      if (!target.desktopPort || !target.vncPassword) throw new Error('Local Docker desktop is missing its viewer port or authentication password');
      password = target.vncPassword;
      upUrl = localDesktopWebSocketUrl(target.desktopPort);
    } else {
      const credentials = await orgo.vncPassword(target.computerId);
      password = credentials.password;
      upUrl = `wss://www.orgo.ai/desktops/${target.computerId}/ws/websockify?token=${encodeURIComponent(password)}${target.screenId !== 'default' ? `&screen=${encodeURIComponent(target.screenId)}` : ''}`;
    }
    upstream = new WebSocket(upUrl, ['binary'], { maxPayload: 32 * 1024 * 1024 });
    upstream.on('message', (data: Buffer) => {
      if (!piping) {
        if (!fromUp.push(Buffer.from(data))) closeAll(1009, 'VNC handshake buffer limit exceeded');
        return;
      }
      if (client.readyState === WebSocket.OPEN) {
        if (exceedsBufferedLimit(client.bufferedAmount, data.length, VNC_FORWARD_BUFFER_LIMIT)) {
          closeAll(1013, 'VNC relay backpressure limit exceeded');
          return;
        }
        client.send(data);
      }
    });
    upstream.on('close', (code, reason) => { fromUp.close(new Error(`upstream closed ${code}`)); closeAll(1000, `upstream ${code} ${reason}`); });
    upstream.on('error', (e) => { fromUp.close(e as Error); closeAll(1011, String(e)); });
    await new Promise<void>((res, rej) => { upstream!.once('open', () => res()); upstream!.once('error', rej); });

    const serverInit = await upstreamHandshake(fromUp, (b) => upstream!.send(b), password);
    await browserHandshake(fromClient, (b) => client.send(b), serverInit);
    // Flush anything that arrived during the handshake, then switch to piping.
    piping = true;
    const leftoverUp = fromUp.takeAll();
    if (leftoverUp.length) {
      if (exceedsBufferedLimit(client.bufferedAmount, leftoverUp.length, VNC_FORWARD_BUFFER_LIMIT)) throw new Error('VNC relay backpressure limit exceeded');
      client.send(leftoverUp);
    }
    const leftoverClient = fromClient.takeAll();
    if (leftoverClient.length) {
      const fwd = mode === 'watch' ? filter.feed(leftoverClient) : leftoverClient;
      if (filter.failed) throw new Error('VNC client message buffer limit exceeded');
      if (fwd.length) {
        if (exceedsBufferedLimit(upstream.bufferedAmount, fwd.length, VNC_FORWARD_BUFFER_LIMIT)) throw new Error('VNC relay backpressure limit exceeded');
        upstream.send(fwd);
      }
    }
  } catch (e: any) {
    console.warn('[vnc] relay failed', e?.message ?? e);
    closeAll(1011, String(e?.message ?? e));
  }
}
