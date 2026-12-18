require('dotenv').config();
const express = require('express');
const path    = require('path');
const http    = require('http');
const { WebSocketServer } = require('ws');
const TelegramBot = require('node-telegram-bot-api');

// ─── Config ───────────────────────────────────────────────────────────────────
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const PORT  = process.env.PORT || 3000;
const MAX_LENGTH = 400; // longer messages can't fit on the board anyway

// Optional allowlist: comma-separated Telegram chat IDs that may post to the board.
// Leave empty to let anyone who finds the bot post.
const ALLOWED_CHAT_IDS = (process.env.ALLOWED_CHAT_IDS || '')
  .split(',').map(s => s.trim()).filter(Boolean);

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
const wss = new WebSocketServer({ server });
const clients = new Set();
let lastMessage = DEFAULT_MESSAGE;

wss.on('connection', (ws) => {
  ws.isAlive = true;
  clients.add(ws);
  ws.send(JSON.stringify({ type: 'message', text: lastMessage }));

  ws.on('pong',  () => { ws.isAlive = true; });
  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => clients.delete(ws));
});

// Hosting proxies (Render, Railway, nginx) silently drop idle sockets.
// Ping every 30s so connections stay open and dead ones are cleaned up.
const heartbeat = setInterval(() => {
  for (const ws of clients) {
    if (!ws.isAlive) { clients.delete(ws); ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (_) { /* socket already closing */ }
  }
}, 30_000);

function broadcast(payload) {
  const json = JSON.stringify(payload);
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.send(json);
  }
}

// ─── Telegram helpers ─────────────────────────────────────────────────────────
// HTML parse mode with escaping: user text containing _ * ` [ used to make
// Telegram reject the reply, and the unhandled rejection crashed the server.
const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function reply(chatId, html) {
  return bot.sendMessage(chatId, html, { parse_mode: 'HTML', disable_web_page_preview: true })
    .catch(err => console.error('[Telegram send error]', err.message));
}

function isAllowed(msg) {
  return ALLOWED_CHAT_IDS.length === 0 || ALLOWED_CHAT_IDS.includes(String(msg.chat.id));
}

const HELP = [
  '📺 <b>FlipBoard</b>',
  '',
  'Send any text and it appears on the board.',
  'New lines start new rows (4 rows max).',
  '',
  '/status – what the board shows now',
  '/clear – blank the board',
  '/help – this message',
].join('\n');

// ─── Telegram bot ─────────────────────────────────────────────────────────────
let bot = null;

if (!TOKEN) {
  console.warn('⚠️  TELEGRAM_BOT_TOKEN is not set — running display-only. Copy .env.example → .env and add your token.');
} else {
  bot = new TelegramBot(TOKEN, { polling: true });

  bot.on('message', (msg) => {
    const text = (msg.text || '').trim();

    if (!isAllowed(msg)) {
      reply(msg.chat.id, `This board is private. Your chat ID is <code>${msg.chat.id}</code>.`);
      return;
    }

    if (!text) {
      reply(msg.chat.id, 'Send text to show it on the board. Photos and stickers can’t be displayed.');
      return;
    }

    // Commands: /cmd or /cmd@BotName, anchored so "/helpful" or "hi /clear" don't match
    const cmd = text.match(/^\/([a-z]+)(?:@\w+)?(?:\s|$)/i);
    if (cmd) {
      switch (cmd[1].toLowerCase()) {
        case 'start':
          return reply(msg.chat.id, '👋 FlipBoard is connected. Send any text to display it.');
        case 'help':
          return reply(msg.chat.id, HELP);
        case 'status':
          return reply(msg.chat.id,
            `📺 <b>On the board:</b>\n<pre>${esc(lastMessage.trim() || '(blank)')}</pre>\n` +
            `👥 Displays connected: <b>${clients.size}</b>`);
        case 'clear':
          lastMessage = ' ';
          broadcast({ type: 'message', text: lastMessage });
          console.log('[Board] Cleared');
          return reply(msg.chat.id, '🧹 Board cleared.');
        default:
          return reply(msg.chat.id, 'Unknown command. Send /help to see what works.');
      }
    }

    const display = text.toUpperCase().slice(0, MAX_LENGTH);
    lastMessage = display;
    broadcast({ type: 'message', text: display });
    reply(msg.chat.id, `✅ Displayed on ${clients.size} screen${clients.size === 1 ? '' : 's'}:\n<i>${esc(display)}</i>`);
    console.log(`[Telegram → Board] ${display.replace(/\n/g, ' | ')}`);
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
  try { if (bot) await bot.stopPolling({ cancel: true }); } catch (_) {}
  for (const ws of clients) ws.close(1001, 'Server restarting');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
