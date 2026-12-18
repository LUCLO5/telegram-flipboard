/* ─────────────────────────────────────────────────────────────────────────
 *  ThemeSelector.js
 *  Theme picker: a miniature corner of the board for each theme, with a
 *  hover ring, a solid ring for the selected theme and arrow-key selection.
 *
 *  Plain-JS port of the ThemeSelector component from Rare UI
 *  (https://www.rareui.com/components/themeselector) by Swami Malode,
 *  MIT + Commons Clause + Attribution. Adapted to preview FlipBoard themes.
 * ─────────────────────────────────────────────────────────────────────────*/
class ThemeSelector {
  /**
   * @param {HTMLElement} container
   * @param {{ themes: {id:string,name:string}[], value: string, onChange: (id:string)=>void, labels?: boolean }} opts
   */
  constructor(container, { themes, value, onChange, labels = true }) {
    this.themes   = themes;
    this.onChange = onChange;
    this.value    = value;

    this.el = document.createElement('div');
    this.el.className = 'ts';
    this.el.setAttribute('role', 'radiogroup');
    this.el.setAttribute('aria-label', 'Theme');
    this.el.dataset.slot = 'theme-selector';

    this.items = themes.map((theme, index) => {
      const option = document.createElement('div');
      option.className = 'ts-option';
      option.innerHTML = `
        <button type="button" class="ts-item" role="radio" aria-label="${theme.name}">
          <span class="ts-frame">${ThemeSelector.preview(theme.id)}</span>
          <span class="ts-ring ts-ring-hover"></span>
          <span class="ts-ring ts-ring-active"></span>
          <span class="ts-focus"></span>
        </button>
        ${labels ? `<span class="ts-label" aria-hidden="true">${theme.name}</span>` : ''}`;
      const button = option.querySelector('button');
      button.addEventListener('click', () => this._select(theme.id));
      button.addEventListener('keydown', (e) => this._onKey(e, index));
      this.el.appendChild(option);
      return { button, option, id: theme.id };
    });

    container.appendChild(this.el);
    this.setValue(value);
  }

  /** The bleeding corner of a tiny board, drawn with that theme's own tokens. */
  static preview(id) {
    const rows = [
      '       ',
      ' HI    ',
      '       ',
    ];
    const tiles = rows.map(row => [...row].map(c =>
      `<span class="ts-tile">${c.trim() ? `<i>${c}</i>` : ''}</span>`).join('')).join('');
    return `
      <span class="ts-preview" data-board-theme="${id}" aria-hidden="true">
        <span class="ts-board">${tiles}</span>
      </span>`;
  }

  setValue(id) {
    this.value = id;
    const selectedIndex = this.items.findIndex(i => i.id === id);
    this.items.forEach((item, index) => {
      const active = item.id === id;
      item.button.setAttribute('aria-checked', String(active));
      item.button.dataset.state = active ? 'checked' : 'unchecked';
      item.option.classList.toggle('is-active', active);
      // with no match, the first item stays reachable by Tab
      item.button.tabIndex = (selectedIndex === -1 ? index === 0 : active) ? 0 : -1;
    });
  }

  focus() {
    (this.items.find(i => i.id === this.value) || this.items[0]).button.focus({ preventScroll: true });
  }

  _select(id) {
    if (id === this.value) return;
    this.setValue(id);
    this.onChange?.(id);
  }

  _onKey(e, index) {
    const steps = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    const n = this.items.length;
    let target;
    if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = n - 1;
    else if (e.key in steps) target = (index + steps[e.key] + n) % n;
    else return;
    e.preventDefault();
    this.items[target].button.focus();
    this._select(this.items[target].id);
  }
}
