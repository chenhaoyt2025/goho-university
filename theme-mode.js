const STORAGE_KEY = 'goho.visualTheme.v1';
const THEMES = Object.freeze({
  cinematic: Object.freeze({ name: '深空电影', shortName: 'CINEMATIC', subtitle: 'CINEMATIC CAPSULE', color: '#091219' }),
  original: Object.freeze({ name: '原有风格', shortName: 'ORIGINAL', subtitle: 'ORIGINAL GOHO', color: '#050711' }),
});

const root = document.documentElement;
const switcher = document.getElementById('themeSwitcher');
const trigger = document.getElementById('themeSwitcherTrigger');
const menu = document.getElementById('themeSwitcherMenu');
const options = document.getElementById('themeSwitcherOptions');
const currentLabel = document.getElementById('themeSwitcherCurrent');
const themeColorMeta = document.querySelector('meta[name="theme-color"]');

if (switcher && trigger && menu && options && currentLabel) {
  const makeOption = (id, theme) => {
    const button = document.createElement('button');
    const label = document.createElement('span');
    const name = document.createElement('strong');
    const subtitle = document.createElement('small');
    const selected = document.createElement('i');

    button.type = 'button';
    button.className = 'theme-switcher-option';
    button.dataset.themeOption = id;
    button.setAttribute('aria-pressed', 'false');
    name.textContent = theme.name;
    subtitle.textContent = theme.subtitle;
    selected.setAttribute('aria-hidden', 'true');
    selected.textContent = '✓';
    label.append(name, subtitle);
    button.append(label, selected);
    return button;
  };

  for (const [id, theme] of Object.entries(THEMES)) options.append(makeOption(id, theme));

  const closeMenu = ({ returnFocus = false } = {}) => {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) trigger.focus();
  };

  const openMenu = () => {
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    options.querySelector(`[data-theme-option="${root.dataset.theme}"]`)?.focus();
  };

  const applyTheme = (id, { persist = true } = {}) => {
    const theme = THEMES[id];
    if (!theme) return;
    root.dataset.theme = id;
    currentLabel.textContent = theme.shortName;
    trigger.setAttribute('aria-label', `选择网页风格，当前为${theme.name}`);
    if (themeColorMeta) themeColorMeta.content = theme.color;
    for (const button of options.querySelectorAll('[data-theme-option]')) {
      button.setAttribute('aria-pressed', String(button.dataset.themeOption === id));
    }
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, id);
      } catch {
        // The selected style remains active for this page session when storage is unavailable.
      }
    }
  };

  trigger.addEventListener('click', () => {
    if (menu.hidden) openMenu();
    else closeMenu();
  });

  options.addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-option]');
    if (!button || !options.contains(button)) return;
    applyTheme(button.dataset.themeOption);
    closeMenu({ returnFocus: true });
  });

  options.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...options.querySelectorAll('[data-theme-option]')];
    const index = buttons.indexOf(document.activeElement);
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? buttons.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[nextIndex]?.focus();
    event.preventDefault();
  });

  document.addEventListener('pointerdown', (event) => {
    if (!switcher.contains(event.target)) closeMenu();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) closeMenu({ returnFocus: true });
  });

  const initialTheme = THEMES[root.dataset.theme] ? root.dataset.theme : 'cinematic';
  applyTheme(initialTheme, { persist: false });
}
