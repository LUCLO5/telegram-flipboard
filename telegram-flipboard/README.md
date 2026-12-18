# 📺 Telegram FlipBoard

A retro split-flap display you control with a Telegram bot.  
Send a message → it flips onto the board in real time on any browser or TV.

Inspired by [flipoff](https://github.com/magnum6actual/flipoff).

---

## Try it without Telegram

Add `?demo` to the address, e.g. **http://localhost:3000/?demo**. A message box replaces the Telegram chat: type messages or any bot command and the board and bot replies behave exactly as they would through Telegram. The demo also works with no server at all: open `public/index.html?demo` from any static host. Demo state stays in that browser.

---

## How It Works

```
Telegram ──► Bot (Node.js) ──► WebSocket ──► Browser Display
```

1. You send a message to your Telegram bot
2. The Node.js server receives it and broadcasts via WebSocket
3. Every connected browser plays the split-flap animation

Multiple displays (TVs, monitors, phones) can connect simultaneously — they all update together.

---

## Quick Start

### 1. Create a Telegram bot

1. Open Telegram, search **@BotFather**
2. Send `/newbot` and follow the prompts
3. Copy the bot token it gives you

### 2. Clone & install

```bash
git clone https://github.com/YOUR_USERNAME/telegram-flipboard.git
cd telegram-flipboard
npm install
```

### 3. Configure

```bash
cp .env.example .env
# Open .env and paste your bot token
```

### 4. Run

```bash
npm start
```

Open **http://localhost:3000** in your browser (or on a TV on the same network).  
Open Telegram, find your bot, and send any message.

---

## Bot Commands

| Command | Action |
|---|---|
| _any text_ | Display it on the board |
| `/status` | What the board shows now, plus screen time settings |
| `/clear` | Blank the board |
| `/showfor 10m` | How long a new message stays up (`30s`, `1h30m`, `forever`) |
| `/screensaver clock` | What shows after that: `clock`, `rotation`, `last` or `blank` |
| `/add TEXT` | Add a message to the rotation (up to 20) |
| `/list` | See the rotation |
| `/remove 2` | Remove message 2 from the rotation |
| `/every 30s` | Time on each rotation message (5s to 1h) |
| `/rotate` | Start the rotation now |
| `/clearlist` | Empty the rotation |
| `/settings` | Current screen time settings |
| `/help` | List commands |

**Screen time** is shared by every display and can also be changed in the Settings panel. The clock is drawn in each display's own time zone. Settings and the rotation are saved to `data/state.json` (set `DATA_FILE` to move it). On Render's free plan that file resets on each deploy.

Set `LOCK_WEB_SCHEDULE=1` to make screen time Telegram-only.

**Private board:** set `ALLOWED_CHAT_IDS` in `.env` to a comma-separated list of chat IDs. Anyone else who messages the bot is told their chat ID and ignored.

**Multi-line messages:** Use newlines in Telegram (shift+enter on desktop) to fill multiple rows on the board.

---

## Themes & settings

Click the gear (or press **S**) to open Settings. Everything is saved on that device.

- **Screen time:** how long new messages stay up, what shows afterwards (clock, rotation, last message or blank) and how fast the rotation moves
- **Themes:** Classic, Departures (airport blue), Porcelain (white), Liquid Glass, Frost (light glass) and Christmas
- **Snowfall:** snow settles on the tiles, flipping tiles shake it off, and a snowmobile plows rows clear. On for the Christmas theme by default, or turn it on for every theme
- **Motion:** flip speed and colour flashes
- **Sound:** on/off and volume
- **Display:** hide the header and footer when the mouse is idle (for TVs)

Kiosk tip: add `?theme=christmas` (or any theme id) to the URL to force a theme on a display.

---

## Customisation

Edit **`public/js/constants.js`** for grid size, speed presets, the default message and the theme list. Theme colours live in **`public/css/themes.css`**; a new theme is one CSS block plus one entry in `THEMES`.

The board sizes itself to fit any screen, so there are no breakpoints to tune.

---

## File Structure

```
telegram-flipboard/
├── server.js                 — Express + Telegram bot + WebSocket server
├── package.json
├── .env.example              — copy → .env, add your token
├── public/
│   ├── index.html
│   ├── css/
│   │   ├── reset.css
│   │   ├── layout.css        — page skeleton (header, board area, footer)
│   │   ├── board.css         — grid container + accent bars
│   │   ├── themes.css        — colour tokens for every theme
│   │   ├── tile.css          — flip tile styling + animations
│   │   └── settings.css      — settings sheet
│   └── js/
│       ├── constants.js      — all config in one place
│       ├── SoundEngine.js    — Web Audio API mechanical click
│       ├── Tile.js           — single tile: scramble + flip animation
│       ├── Board.js          — grid manager, word-wrap, layout
│       ├── Settings.js       — saved preferences
│       ├── SettingsPanel.js  — settings sheet UI
│       ├── SnowLayer.js      — snowfall, drifts and the snowmobile
│       ├── TelegramReceiver.js — WebSocket client w/ auto-reconnect
│       ├── KeyboardController.js — F = fullscreen, M = mute
│       └── main.js           — entry point
```

---

## Running on a TV / LAN

1. Find your computer's local IP: `ipconfig` (Windows) or `ifconfig` (Mac/Linux)
2. Open `http://YOUR_IP:3000` on the TV browser
3. Press **F** for fullscreen

The display auto-reconnects if the server restarts — no manual refresh needed.

---

## Deploy to a Server (optional)

To control the board from anywhere (not just your LAN):

```bash
# On a VPS (e.g. DigitalOcean, Railway, Render)
git clone https://github.com/YOUR_USERNAME/telegram-flipboard.git
cd telegram-flipboard
npm install
TELEGRAM_BOT_TOKEN=your_token PORT=3000 npm start
```

**Render:** `render.yaml` in the repo root deploys the `telegram-flipboard/` folder. Add `TELEGRAM_BOT_TOKEN` in the Render dashboard. The free plan sleeps after inactivity; displays reconnect automatically when it wakes.

Point your TV browser at the server's public IP/domain.

---

## Keyboard Shortcuts

| Key      | Action            |
|----------|-------------------|
| `F`      | Toggle fullscreen |
| `M`      | Toggle sound      |
| `S`      | Open settings     |
| `Escape` | Exit fullscreen   |

---

## Credits

The theme selector and duration picker are plain-JS ports of
[ThemeSelector](https://www.rareui.com/components/themeselector) and
[DurationPicker](https://www.rareui.com/components/durationpicker) from
[Rare UI](https://www.rareui.com) by Swami Malode (MIT + Commons Clause + Attribution).

## License

MIT — do whatever you want with it.
