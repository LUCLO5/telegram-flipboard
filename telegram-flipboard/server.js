require('dotenv').config();
const express = require('express');
const path    = require('path');
const http    = require('http');
const { WebSocketServer } = require('ws');
const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const { Schedule, respond, COMMAND_MENU } = require('./public/js/Schedule.js');

// ─── Config ───────────────────────────────────────────────────────────────────
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const PORT  = process.env.PORT || 3000;
const DATA_FILE  = process.env.DATA_FILE || path.join(__dirname, 'data', 'state.json');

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
  storage: {
    load: () => JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')),
    save: (state) => {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
    },
  },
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
// Replies use HTML parse mode; user text is escaped in Schedule.js (unescaped
// text used to make Telegram reject the reply and crash the server).
function reply(chatId, html) {
  return bot.sendMessage(chatId, html, { parse_mode: 'HTML', disable_web_page_preview: true })
    .catch(err => console.error('[Telegram send error]', err.message));
}

function isAllowed(msg) {
  return ALLOWED_CHAT_IDS.length === 0 || ALLOWED_CHAT_IDS.includes(String(msg.chat.id));
}

// ─── Telegram bot ─────────────────────────────────────────────────────────────
let bot = null;

if (!TOKEN) {
  console.warn('⚠️  TELEGRAM_BOT_TOKEN is not set — running display-only. Copy .env.example → .env and add your token.');
} else {
  bot = new TelegramBot(TOKEN, { polling: true });

  bot.setMyCommands(COMMAND_MENU).catch(() => {});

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

    reply(chat, respond(schedule, text, { displays: clients.size }));
    if (!text.startsWith('/')) console.log(`[Telegram → Board] ${text.replace(/\n/g, ' | ')}`);
  });

  bot.on('polling_error', (err) => {
    // 409 = another instance is polling with the same token (e.g. during a redeploy)
    console.error('[Telegram polling error]', err.code, err.message);
  });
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

