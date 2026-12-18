# Telegram FlipBoard

A split-flap display you control from Telegram. Send your bot a message and it flips onto every screen showing the board, letter by letter, with a mechanical click. Put it on a TV, a spare monitor or a phone; every screen stays in sync.

![The Christmas theme: snow piles up on the tiles until a snowmobile plows it off](docs/christmas.jpg)

## What it does

- **Messages from Telegram.** Text your bot and the board updates within a second. New lines in your message become new rows.
- **Screen time.** Choose how long a message stays up. After that the board shows a clock, cycles through saved messages, keeps the last message or goes blank.
- **Rotation.** Save up to 20 messages and the board cycles through them on a timer, like a departures board or a menu.
- **Six themes.** Classic amber, airport blue, porcelain white, liquid glass, frost, and a Christmas board with falling snow.
- **Settings on every screen.** Theme, flip speed, sound and screen time, from the gear in the corner.

![Settings: theme picker and screen time](docs/settings.jpg)

## Try it in two minutes, no Telegram needed

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
git clone https://github.com/LUCLO5/telegram-flipboard.git
cd telegram-flipboard/telegram-flipboard
npm install
npm start
```

Then open **http://localhost:3000/?demo**. A message box at the bottom stands in for Telegram: type a message, or any of the commands below, and the board responds exactly as it would to the bot.

![Demo mode: type in the box and the board flips](docs/demo.jpg)

## Connect your Telegram bot

1. In Telegram, message **@BotFather**, send `/newbot` and follow the prompts. Copy the token it gives you.
2. In the `telegram-flipboard` folder, copy `.env.example` to `.env` and paste the token after `TELEGRAM_BOT_TOKEN=`.
3. Run `npm start` and open **http://localhost:3000** (no `?demo`).
4. Message your bot. The board flips.

To show the board on a TV or another computer on your Wi-Fi, open `http://YOUR-COMPUTER'S-IP:3000` there and press **F** for full screen.

**Keep it private:** anyone who finds your bot can post to the board. Set `ALLOWED_CHAT_IDS` in `.env` to your own chat ID; the bot tells anyone else their ID and ignores them, so message it once to find yours.

## Bot commands

| Send this | What happens |
|---|---|
| any text | It appears on the board |
| `/showfor 10m` | New messages stay up 10 minutes (`30s`, `1h30m`, `forever`) |
| `/screensaver clock` | What shows afterwards: `clock`, `rotation`, `last` or `blank` |
| `/add GOOD MORNING` | Save a message to the rotation |
| `/list` | See the rotation |
| `/remove 2` | Remove message 2 |
| `/every 30s` | How long each rotation message stays up |
| `/rotate` | Start the rotation now |
| `/status` | What's on the board, and the current settings |
| `/clear` | Blank the board |
| `/help` | All commands |

## Put it online

The repo includes a `render.yaml` for [Render](https://render.com): create a new **Blueprint** from this repo, add your `TELEGRAM_BOT_TOKEN` when asked, and open the URL Render gives you on any screen. On Render's free plan the server sleeps when idle and screen-time settings reset on each deploy; screens reconnect on their own when it wakes.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `F` | Full screen |
| `M` | Sound on or off |
| `S` | Settings |

## More

Configuration, the file layout and how to add your own theme are in [`telegram-flipboard/README.md`](telegram-flipboard/README.md).

The theme picker and duration picker are adapted from [Rare UI](https://www.rareui.com) by Swami Malode. Inspired by [flipoff](https://github.com/magnum6actual/flipoff). MIT licensed.
