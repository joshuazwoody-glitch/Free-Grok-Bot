import { orgo } from './orgo.js';
import { runInBotSandbox } from './docker-sandbox.js';
import { screenFor } from './computer.js';

type Target = Awaited<ReturnType<typeof screenFor>>;

function assertCoordinate(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 16384) throw new Error(`Invalid ${label} coordinate`);
  return n;
}
const quote = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'";

async function localCommand(botId: string, command: string, timeout = 30, maxOutputChars = 20000) {
  const result = await runInBotSandbox(botId, command, timeout, maxOutputChars);
  if (result.exit_code !== 0) throw new Error(result.output || `Local desktop command exited ${result.exit_code}`);
  return result.output;
}

export async function runBotComputerCommand(userId: string, botId: string, command: string, timeout = 120) {
  const target = await screenFor(userId, botId);
  if (target.runtime === 'docker-sbx') {
    const result = await runInBotSandbox(botId, command, timeout);
    return { success: result.exit_code === 0, exit_code: result.exit_code, output: result.output };
  }
  return orgo.bash(target.computerId, target.screenId, command, timeout);
}

export async function screenshotBotComputer(userId: string, botId: string) {
  const target = await screenFor(userId, botId);
  if (target.runtime === 'orgo') return orgo.screenshot(target.computerId, target.screenId);
  const image = await localCommand(
    botId,
    'DISPLAY=:99 scrot -q 65 /tmp/free-grok-bot/screenshot.jpg && base64 -w0 /tmp/free-grok-bot/screenshot.jpg',
    30,
    1_000_000,
  );
  if (!/^[A-Za-z0-9+/=]+$/.test(image)) throw new Error('Local desktop returned an invalid screenshot payload');
  return { image, mime_type: 'image/jpeg', width: 1280, height: 800 };
}

export async function clickBotComputer(userId: string, botId: string, args: { x: number; y: number; button?: string; double?: boolean }) {
  const target = await screenFor(userId, botId);
  const x = assertCoordinate(args.x, 'x');
  const y = assertCoordinate(args.y, 'y');
  const button = args.button ?? 'left';
  if (!['left', 'right', 'middle'].includes(button)) throw new Error('Unsupported mouse button');
  if (target.runtime === 'orgo') return orgo.click(target.computerId, target.screenId, { x, y, button, double: !!args.double });
  const click = button === 'left' ? 1 : button === 'middle' ? 2 : 3;
  return localCommand(botId, `DISPLAY=:99 xdotool mousemove --sync ${x} ${y} click --repeat ${args.double ? 2 : 1} --delay 90 ${click}`);
}

export async function typeBotComputer(userId: string, botId: string, text: string) {
  const target = await screenFor(userId, botId);
  if (target.runtime === 'orgo') return orgo.type(target.computerId, target.screenId, text);
  const encoded = Buffer.from(text, 'utf8').toString('base64');
  return localCommand(botId, `printf '%s' '${encoded}' | base64 -d > /tmp/free-grok-bot/typed.txt && DISPLAY=:99 xdotool type --clearmodifiers --delay 1 --file /tmp/free-grok-bot/typed.txt`, 60);
}

export async function keyBotComputer(userId: string, botId: string, keys: string) {
  const target = await screenFor(userId, botId);
  if (target.runtime === 'orgo') return orgo.key(target.computerId, target.screenId, keys);
  if (!/^[A-Za-z0-9_+.-]{1,100}$/.test(keys)) throw new Error('Invalid key combination');
  return localCommand(botId, `DISPLAY=:99 xdotool key --clearmodifiers ${quote(keys)}`);
}

export async function scrollBotComputer(userId: string, botId: string, args: { x: number; y: number; direction: 'up' | 'down'; amount: number }) {
  const target = await screenFor(userId, botId);
  const x = assertCoordinate(args.x, 'x');
  const y = assertCoordinate(args.y, 'y');
  const amount = Math.min(30, Math.max(1, Math.floor(Number(args.amount) || 3)));
  if (target.runtime === 'orgo') return orgo.scroll(target.computerId, target.screenId, { x, y, direction: args.direction, amount });
  const button = args.direction === 'up' ? 4 : 5;
  return localCommand(botId, `DISPLAY=:99 xdotool mousemove --sync ${x} ${y} click --repeat ${amount} --delay 50 ${button}`);
}

export async function dragBotComputer(userId: string, botId: string, args: { start_x: number; start_y: number; end_x: number; end_y: number }) {
  const target = await screenFor(userId, botId);
  const sx = assertCoordinate(args.start_x, 'start x');
  const sy = assertCoordinate(args.start_y, 'start y');
  const ex = assertCoordinate(args.end_x, 'end x');
  const ey = assertCoordinate(args.end_y, 'end y');
  if (target.runtime === 'orgo') return orgo.drag(target.computerId, target.screenId, { start_x: sx, start_y: sy, end_x: ex, end_y: ey });
  return localCommand(botId, `DISPLAY=:99 xdotool mousemove --sync ${sx} ${sy} mousedown 1 mousemove --sync ${ex} ${ey} mouseup 1`);
}
