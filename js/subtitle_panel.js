// The player's subtitle menu: the language, how the lines look, and their
// timing and direction. The player applies each choice as it is made.
import * as store from './store.js';
import { t, isArabic, subtitleOptions } from './i18n.js';
import { h, clear, icon, select, holdButton } from './ui.js';

// `o`: languages, language, delay and direction (read when painting), and
// what to do: onLanguage, onLook, onDelay(tenths), onDirection, onClose.
export function subtitlePanel(o) {
  const row = (name, label, ...controls) => h('div', { class: 'sub-row', 'data-row': name }, h('span', {}, label), controls);
  const step = (label, sign, run) => h('button', { class: 'ctl', 'aria-label': label, title: label, onclick: run }, sign);
  const look = (name, label, pref) => row(name, t(label),
    select(t(label), subtitleOptions[name](), store.pref(pref), v => { store.setPref(pref, v); o.onLook(); }));

  const sizes = subtitleOptions.size();
  const size = h('output', {});
  const resize = by => {
    const next = sizes[sizes.findIndex(([v]) => v === store.pref('subtitleSize')) + by];
    if (!next) return;
    store.setPref('subtitleSize', next[0]);
    paint();
    o.onLook();
  };
  const delay = h('output', {});
  const shift = by => { o.onDelay(by === null ? 0 : o.delay() + by); paint(); };
  const direction = select(t('direction'), ['auto', 'rtl', 'ltr'].map(v => [v, t(v)]), 'auto', o.onDirection);
  const directionRow = row('direction', t('direction'), direction);

  const el = h('div', { class: 'sub-panel', role: 'dialog', 'aria-label': t('subtitles') },
    h('div', { class: 'sub-head' }, h('b', {}, t('subtitles')),
      h('button', { class: 'ctl', 'aria-label': t('close'), title: t('close'), onclick: o.onClose }, icon('close'))),
    row('language', t('language'), select(t('language'), o.languages.map(l => [l, t(l)]).concat([['off', t('off')]]),
      o.language(), v => { o.onLanguage(v); paint(); })),
    row('size', t('size'), h('span', { class: 'sub-steps' }, step(t('smaller'), '−', () => resize(-1)), size, step(t('bigger'), '+', () => resize(1)))),
    look('color', 'color', 'subtitleColor'),
    look('background', 'background', 'subtitleBackground'),
    look('position', 'place', 'subtitlePosition'),
    row('sync', t('sync'), h('span', { class: 'sub-steps' },
      holdButton(t('earlier'), '−', n => shift(-n)), delay, holdButton(t('later'), '+', n => shift(n)))),
    directionRow,
    row('reset', '', h('button', { class: 'btn', onclick: () => shift(null) }, t('resetSync'))));

  function paint() {
    const language = o.language(), tenths = o.delay();
    size.textContent = t(store.pref('subtitleSize'));
    const number = (tenths > 0 ? '+' : tenths < 0 ? '−' : '') + (Math.abs(tenths) / 10).toFixed(1);
    // In Arabic the sign would jump to the number's other side.
    clear(delay).textContent = t('syncSeconds', isArabic() ? `\u2066${number}\u2069` : number);
    direction.value = o.direction();
    directionRow.hidden = language !== 'ar';
    for (const control of el.querySelectorAll('[data-row]:not([data-row=language]) button, [data-row]:not([data-row=language]) select')) {
      control.disabled = language === 'off';
    }
  }
  paint();
  return el;
}
