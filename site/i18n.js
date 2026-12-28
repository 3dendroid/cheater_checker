import { RU } from './ru.js';

const KEY = 'language';

function choose() {
  if (typeof document === 'undefined') return 'en'; // the tests
  let saved = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // Storage is forbidden: the language of the browser decides.
  }
  return saved ?? (navigator.language?.startsWith('ru') ? 'ru' : 'en');
}

export const language = choose();
const locale = language === 'ru' ? 'ru-RU' : 'en-GB';

/** The text in the chosen language, `{name}` is replaced by `values.name`. A text without a translation stays in English. */
export function t(text, values = {}) {
  let found = language === 'ru' && Object.hasOwn(RU, text) ? RU[text] : text;
  if (typeof found === 'function') found = found(values);
  return found.replace(/\{(\w+)\}/g, (_, name) => (typeof values[name] === 'number' ? number(values[name]) : values[name]));
}

/** An error of the worker, "Faceit: error 503". */
export function tError(text) {
  const [, site, rest] = text.match(/^([\w ]+): (.+)$/) ?? [];
  if (!site) return t(text);
  return `${t(site)}: ${rest.startsWith('error ') ? `${t('error')} ${rest.slice(6)}` : t(rest)}`;
}

/** `least` digits after the point are always written. */
export const number = (value, digits = 2, least = 0) =>
  value.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: least });

export const date = (time) => new Date(time).toLocaleDateString(locale, { dateStyle: 'medium' }).replace(' г.', '');

export function switchLanguage() {
  try {
    localStorage.setItem(KEY, language === 'ru' ? 'en' : 'ru');
  } catch {
    return;
  }
  location.reload();
}
