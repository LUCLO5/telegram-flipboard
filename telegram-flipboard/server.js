require('dotenv').config();
const express = require('express');
const path    = require('path');
const http    = require('http');
const { WebSocketServer } = require('ws');
const TelegramBot = require('node-telegram-bot-api');
const { Schedule, parseDuration, formatDuration } = require('./schedule');

// ─── Config ───────────────────────────────────────────────────────────────────
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const PORT  = process.env.PORT || 3000;
const DATA_FILE  = process.env.DATA_FILE || path.join(__dirname, 'data', 'state.json');
const MAX_LENGTH = 400; // longer messages can't fit on the board anyway

// Optional allowlist: comma-separated Telegram chat IDs that may control the board.
const ALLOWED_CHAT_IDS = (process.env.ALLOWED_CHAT_IDS || '')
  .split(',').map(s => s.trim()).filter(Boolean);

// Set to 1 to stop the web Settings panel from changing screen time (Telegram only).
const LOCK_WEB_SCHEDULE = process.env.LOCK_WEB_SCHEDULE === '1';

const DEFAULT_MESSAGE = 'WELCOME TO FLIPBOARD\nSEND A TELEGRAM MESSAGE';

// ─── HTTP + static files ──────────────────────────────────────────────────────
const app    = express();
const server = http.createServer(app);

app.disable('x-powered-by');
app.get('/health', (_req, res) => {
  res.json({ ok: true, displays: clients.size, bot: Boolean(bot) });
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

// ─── WebSocket server ─────────────────────────────────────────────────────────
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const clients = new Set();

function broadcast(payload) {
  const json = JSON.stringify(payload);
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.send(json);
  }
}

const schedule = new Schedule({
  file: DATA_FILE,
  defaultMessage: DEFAULT_MESSAGE,
  onShow:   (frame)  => broadcast(frame),
  onConfig: (config) => broadcast({ type: 'config', config: { ...config, locked: LOCK_WEB_SCHEDULE } }),
});

wss.on('connection', (ws) => {
  ws.isAlive = true;
  clients.add(ws);
  ws.send(JSON.stringify(schedule.current()));
  ws.send(JSON.stringify({ type: 'config', config: { ...schedule.publicConfig(), locked: LOCK_WEB_SCHEDULE } }));

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (_) { return; }
    if (msg?.type !== 'set' || LOCK_WEB_SCHEDULE) return;
    if (!['holdSeconds', 'cycleSeconds', 'idle'].includes(msg.key)) return;
    const err = schedule.set(msg.key, msg.value);
    if (err) ws.send(JSON.stringify({ type: 'error', message: err }));
  });

  ws.on('pong',  () => { ws.isAlive = true; });
  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => clients.delete(ws));
});

// Hosting proxies (Render, Railway, nginx) silently drop idle sockets.
const heartbeat = setInterval(() => {
  for (const ws of clients) {
    if (!ws.isAlive) { clients.delete(ws); ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (_) { /* socket already closing */ }
  }
}, 30_000);

// ─── Telegram helpers ─────────────────────────────────────────────────────────
// HTML parse mode with escaping: unescaped user text used to make Telegram
// reject the reply, and the unhandled rejection crashed the server.
const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function reply(chatId, html) {
  return bot.sendMessage(chatId, html, { parse_mode: 'HTML', disable_web_page_preview: true })
    .catch(err => console.error('[Telegram send error]', err.message));
}

function isAllowed(msg) {
  return ALLOWED_CHAT_IDS.length === 0 || ALLOWED_CHAT_IDS.includes(String(msg.chat.id));
}

const SCREENSAVER_NAMES = {
  clock:    'the clock',
  rotation: 'your rotation',
  last:     'the last message',
  blank:    'a blank board',
};

function settingsSummary() {
  const c = schedule.config;
  return [
    `⏱ New messages stay up: <b>${formatDuration(c.holdSeconds, 'holdSeconds')}</b>`,
    `🌙 Then the board shows: <b>${SCREENSAVER_NAMES[c.idle]}</b>`,
    `🔁 Rotation: <b>${c.rotation.length}</b> message${c.rotation.length === 1 ? '' : 's'}, every <b>${formatDuration(c.cycleSeconds)}</b>`,
  ].join('\n');
}

const HELP = [
  '📺 <b>FlipBoard</b>',
  '',
  'Send any text and it appears on the board. New lines start new rows (4 rows max).',
  '',
  '<b>Board</b>',
  '/status – what the board shows now',
  '/clear – blank the board',
  '',
  '<b>Screen time</b>',
  '/showfor 10m – how long a new message stays up (or <code>forever</code>)',
  '/screensaver clock – what shows afterwards: <code>clock</code>, <code>rotation</code>, <code>last</code> or <code>blank</code>',
  '/settings – current screen time settings',
  '',
  '<b>Rotation</b>',
  '/add TEXT – add a message to the rotation',
  '/list – see the rotation',
  '/remove 2 – remove message 2',
  '/every 30s – time between rotation messages',
  '/rotate – start the rotation now',
  '/clearlist – empty the rotation',
].join('\n');

// ─── Telegram bot ─────────────────────────────────────────────────────────────
let bot = null;

if (!TOKEN) {
  console.warn('⚠️  TELEGRAM_BOT_TOKEN is not set — running display-only. Copy .env.example → .env and add your token.');
} else {
  bot = new TelegramBot(TOKEN, { polling: true });

  bot.setMyCommands([
    { command: 'help',        description: 'All commands' },
    { command: 'status',      description: 'What the board shows now' },
    { command: 'showfor',     description: 'How long a new message stays up' },
    { command: 'screensaver', description: 'What shows afterwards' },
    { command: 'add',         description: 'Add a message to the rotation' },
    { command: 'list',        description: 'See the rotation' },
    { command: 'remove',      description: 'Remove a rotation message' },
    { command: 'every',       description: 'Time between rotation messages' },
    { command: 'rotate',      description: 'Start the rotation now' },
    { command: 'settings',    description: 'Screen time settings' },
    { command: 'clear',       description: 'Blank the board' },
  ]).catch(() => {});

  bot.on('message', (msg) => {
    const text = (msg.text || '').trim();
    const chat = msg.chat.id;

    if (!isAllowed(msg)) {
      reply(chat, `This board is private. Your chat ID is <code>${chat}</code>.`);
      return;
    }

    if (!text) {
      reply(chat, 'Send text to show it on the board. Photos and stickers can’t be displayed.');
      return;
    }

    // Commands: /cmd or /cmd@BotName, anchored so "/helpful" or "hi /clear" don't match
    const cmd = text.match(/^\/([a-z]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
    if (cmd) return handleCommand(chat, cmd[1].toLowerCase(), (cmd[2] || '').trim());

    const display = text.toUpperCase().slice(0, MAX_LENGTH);
    schedule.showLive(display);
    const hold = schedule.config.holdSeconds;
    reply(chat,
      `✅ On ${clients.size} screen${clients.size === 1 ? '' : 's'}` +
      (hold ? ` for ${formatDuration(hold)}` : '') + `:\n<i>${esc(display)}</i>`);
    console.log(`[Telegram → Board] ${display.replace(/\n/g, ' | ')}`);
  });

  bot.on('polling_error', (err) => {
    // 409 = another instance is polling with the same token (e.g. during a redeploy)
    console.error('[Telegram polling error]', err.code, err.message);
  });
}

function handleCommand(chat, name, arg) {
  const c = schedule.config;
  switch (name) {
    case 'start':
      return reply(chat, '👋 FlipBoard is connected. Send any text to display it, or /help for more.');

    case 'help':
      return reply(chat, HELP);

    case 'status': {
      const f = schedule.current();
      const showing = f.type === 'clock' ? '(the clock)' : (f.text.trim() || '(blank)');
      return reply(chat,
        `📺 <b>On the board:</b>\n<pre>${esc(showing)}</pre>\n` +
        `👥 Displays connected: <b>${clients.size}</b>\n\n${settingsSummary()}`);
    }

    case 'clear':
      schedule.showLive(' ');
      return reply(chat, '🧹 Board cleared.');

    case 'settings':
      return reply(chat, settingsSummary());

    case 'showfor': {
      if (!arg) return reply(chat, `New messages stay up ${formatDuration(c.holdSeconds, 'holdSeconds')}.\nChange it with e.g. <code>/showfor 10m</code>, <code>/showfor 1h</code> or <code>/showfor forever</code>.`);
      const sec = parseDuration(arg);
      if (sec === null) return reply(chat, 'I couldn’t read that time. Try <code>30s</code>, <code>10m</code>, <code>1h30m</code> or <code>forever</code>.');
      const err = schedule.set('holdSeconds', sec);
      if (err) return reply(chat, err);
      return reply(chat, sec
        ? `⏱ New messages now stay up for ${formatDuration(sec)}, then the board shows ${SCREENSAVER_NAMES[c.idle]}.`
        : '⏱ New messages now stay up until the next one arrives.');
    }

    case 'screensaver': {
      const mode = arg.toLowerCase().replace(/^the\s+/, '');
      if (!mode) return reply(chat, `After a message’s time is up, the board shows ${SCREENSAVER_NAMES[c.idle]}.\nChange it with <code>/screensaver clock</code>, <code>rotation</code>, <code>last</code> or <code>blank</code>.`);
      const err = schedule.set('idle', mode);
      if (err) return reply(chat, err);
      const note = mode === 'rotation' && !c.rotation.length ? '\nYour rotation is empty, so the last message stays up. Add some with /add.' : '';
      return reply(chat, `🌙 Showing ${SCREENSAVER_NAMES[mode]} now, and after each message’s time is up.${note}`);
    }

    case 'add': {
      if (!arg) return reply(chat, 'Add the text after the command, e.g. <code>/add GOOD MORNING</code>.');
      const text = arg.toUpperCase().slice(0, MAX_LENGTH);
      const err = schedule.addToRotation(text);
      if (err) return reply(chat, err);
      const tip = c.idle !== 'rotation' ? '\nSend /rotate to start it, or <code>/screensaver rotation</code> to show it whenever the board is idle.' : '';
      return reply(chat, `➕ Added as #${c.rotation.length}:\n<i>${esc(text)}</i>${tip}`);
    }

    case 'list': {
      if (!c.rotation.length) return reply(chat, 'The rotation is empty. Add messages with <code>/add TEXT</code>.');
      const lines = c.rotation.map((t, i) => `${i + 1}. ${esc(t.replace(/\n/g, ' / '))}`);
      return reply(chat, `🔁 <b>Rotation</b>, every ${formatDuration(c.cycleSeconds)}\n\n${lines.join('\n')}`);
    }

    case 'remove': {
      const result = schedule.removeFromRotation(parseInt(arg, 10));
      if (typeof result === 'string') return reply(chat, result);
      return reply(chat, `➖ Removed: <i>${esc(result.removed)}</i>`);
    }

    case 'clearlist':
      schedule.clearRotation();
      return reply(chat, '🗑 Rotation emptied.');

    case 'every': {
      if (!arg) return reply(chat, `Rotation messages change every ${formatDuration(c.cycleSeconds)}. Change it with e.g. <code>/every 45s</code>.`);
      const sec = parseDuration(arg);
      if (!sec) return reply(chat, 'I couldn’t read that time. Try <code>15s</code>, <code>1m</code> or <code>5m</code>.');
      const err = schedule.set('cycleSeconds', sec);
      if (err) return reply(chat, err);
      return reply(chat, `🔁 Rotation messages now change every ${formatDuration(sec)}.`);
    }

    case 'rotate': {
      if (!c.rotation.length) return reply(chat, 'The rotation is empty. Add messages with <code>/add TEXT</code> first.');
      schedule.set('idle', 'rotation');
      return reply(chat, `🔁 Rotating ${c.rotation.length} message${c.rotation.length === 1 ? '' : 's'} every ${formatDuration(c.cycleSeconds)}. It’s also the screensaver now.`);
    }

    default:
      return reply(chat, 'Unknown command. Send /help to see what works.');
  }
}

process.on('unhandledRejection', (err) => console.error('[Unhandled rejection]', err));

// ─── Start / stop ─────────────────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`🚀  FlipBoard running at http://localhost:${PORT}`);
  if (bot) console.log('📱  Telegram bot active — send messages to control the board');
});

// Stop polling cleanly so the next deploy doesn't hit a 409 conflict.
async function shutdown(signal) {
  console.log(`[${signal}] shutting down`);
  clearInterval(heartbeat);
  schedule.stop();
  try { if (bot) await bot.stopPolling({ cancel: true }); } catch (_) {}
  for (const ws of clients) ws.close(1001, 'Server restarting');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

