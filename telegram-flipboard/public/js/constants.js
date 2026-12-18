/* ─────────────────────────────────────────────────────────────────────────
 *  constants.js — edit here to customise the board
 * ─────────────────────────────────────────────────────────────────────────*/
window.CONSTANTS = {
  // ── Grid ────────────────────────────────────────────────────────────────
  GRID_COLS: 26,   // characters per row
  GRID_ROWS: 4,    // number of rows

  // ── Character set (must include space). Anything else is shown as a blank.
  CHARS: ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?@#$%&*()+-=/:;\'"',

  // ── Flip speed presets (chosen in Settings) ──────────────────────────────
  SPEEDS: {
    calm:   { steps: 10, interval: 62, stagger: 14 },
    normal: { steps: 8,  interval: 45, stagger: 8  },
    quick:  { steps: 5,  interval: 32, stagger: 4  },
  },

  // ── Default message on load (before the server sends the current one) ────
  DEFAULT_MESSAGE: 'WELCOME TO FLIPBOARD\nSEND A TELEGRAM MESSAGE',
};

/* Themes. `flashes` are the colours tiles blink through while scrambling;
 * everything visual lives in css/themes.css under [data-board-theme="id"]. */
window.THEMES = [
  { id: 'classic',    name: 'Classic',      note: 'Amber on black',
    flashes: ['#7c1010', '#6d1f6d', '#0f3d6d', '#0d5c3a', '#7a4500', '#2a2a8a'] },
  { id: 'departures', name: 'Departures',   note: 'Airport blue',
    flashes: ['#1d4ed8', '#0ea5e9', '#f2c230', '#1e3a8a', '#ffffff33'] },
  { id: 'porcelain',  name: 'Porcelain',    note: 'Clean white',
    flashes: ['#dbe4f0', '#f4d9d0', '#d9ecdf', '#ece3f7', '#f6ecc9'] },
  { id: 'glass',      name: 'Liquid Glass', note: 'Dark, frosted',
    flashes: ['#6d5dfc66', '#22d3ee55', '#f472b655', '#a3e63544'] },
  { id: 'frost',      name: 'Frost',        note: 'Light glass, blue ink',
    flashes: ['#93c5fd88', '#c4b5fd88', '#99f6e488', '#ffffffcc'] },
  { id: 'christmas',  name: 'Christmas',    note: 'Pine, gold and snow',
    flashes: ['#b3001b', '#c9a227', '#14532d', '#7a0c16', '#e8e2cf'] },
];
