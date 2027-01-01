// The player: one <video> with our own controls. Streams are plain MP4 files,
// so the browser's decoder does all the work and no player library is needed.
import * as api from './api.js';
import * as store from './store.js';
import { pickQuality } from './parse.js';
import { writtenDirection, prepareCue, shifted, missingSubtitle, placeCues } from './subtitles.js';
import { subtitlePanel } from './subtitle_panel.js';
import { t, local, episodeName } from './i18n.js';
import { h, add, clear, icon, loader, select, toast, errorBox } from './ui.js';

const clock = s => {
  s = Math.max(0, Math.floor(s || 0));
  const two = n => String(n).padStart(2, '0');
  const hours = Math.floor(s / 3600);
  return (hours ? hours + ':' + two(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + two(s % 60);
};
const qualityName = n => (n === 2160 ? '4K' : n + 'p');

// Automatic: what the screen can show and the connection can likely carry.
function wantedHeight() {
  const chosen = Number(store.pref('quality'));
  if (chosen) return chosen;
  const c = navigator.connection || {};
  if (c.saveData || /2g/.test(c.effectiveType || '')) return 360;
  if (c.effectiveType === '3g') return 480;
  return Math.min(screen.width, screen.height) < 600 ? 720 : 1080;
}

export function watch(firstId) {
  // No crossorigin attribute: the CDN's redirect has no CORS header.
  const video = h('video', { playsinline: true, 'webkit-playsinline': true, preload: 'auto' });
  const cues = h('div', { class: 'cues', 'aria-hidden': 'true' });
  const busy = h('div', { class: 'player-busy' }, loader());
  const heading = h('div', { class: 'player-title' });
  const chips = h('div', { class: 'player-chips' });
  const offer = h('div', { class: 'offer' });
  const failure = h('div', { class: 'failure' });
  const button = (name, label, run, cls) => h('button', { class: cls || 'ctl', 'aria-label': t(label), title: t(label), onclick: run }, icon(name));
  const playButton = button('play', 'play', () => toggle(), 'big');
  const muteButton = button('volume', 'mute', () => { video.muted = !video.muted; });
  const volume = h('input', { type: 'range', class: 'volume', min: 0, max: 1, step: 0.05, 'aria-label': t('volume') });
  const nextButton = button('skip', 'nextEpisode', () => playNext());
  const seek = h('input', { type: 'range', class: 'seek', min: 0, max: 1, step: 'any', value: 0, 'aria-label': t('position') });
  const played = h('i', { class: 'played' }), buffered = h('i', { class: 'buffered' });
  const preview = h('div', { class: 'preview' }, h('i'), h('span'));
  const bar = h('div', { class: 'seekbar' }, buffered, played, seek, preview);
  const now = h('span', { class: 'time' }, '0:00'), left = h('span', { class: 'time' });
  const bottomBar = h('div', { class: 'player-bottom', dir: 'ltr' }, now, bar, left, muteButton, volume, nextButton, button('full', 'fullScreen', () => fullScreen()));
  const el = h('div', { class: 'player', tabindex: -1 },
    video, cues, busy,
    h('div', { class: 'shade' }),
    h('div', { class: 'player-top' }, button('prev', 'back', () => window.goBack(), 'ctl back'), heading, chips),
    h('div', { class: 'player-mid', dir: 'ltr' },
      h('button', { class: 'ctl ten', 'aria-label': t('back10'), onclick: () => jump(-10) }, '−10'), playButton,
      h('button', { class: 'ctl ten', 'aria-label': t('forward10'), onclick: () => jump(10) }, '+10')),
    bottomBar,
    offer, failure);

  const page = { el, title: '', keep: false };
  let id = firstId, turn = 0, dead = false;
  let info = null, show = null, list = [], episode = null, next = null;
  let sources = [], source = null, plan = [], wanted = wantedHeight(), auto = store.pref('quality') === 'auto';
  let resumeTo = 0, shouldPlay = true, savedAt = 0, steadyFrom = 0, stalls = [], watchdog, hideTimer;
  let subtitle = store.pref('subtitles'), textTrack = null, trackEl = null, blob = '', sheets = null;
  let fit = 'fit', missingSaid = '';
  const step = Number(store.pref('skipLength')), skipsIntros = store.pref('skipIntros') === 'on';

  // ---- Opening a video ----

  async function open(videoId) {
    const mine = ++turn;
    const stale = () => dead || mine !== turn;
    id = videoId;
    info = episode = next = null;
    sheets = null;
    kept.clear();
    skipped = 0;
    quiet = false;
    closePanel(false);
    clear(offer); clear(failure);
    offers();
    setSubtitle(null);
    el.classList.add('loading');
    wake();
    try {
      // Streams and details together: the picture doesn't wait for the rest.
      const [found, details] = await Promise.all([api.streams(videoId), api.details(videoId).catch(() => null)]);
      if (stale()) return;
      if (!found.length) return fail(t('notPlayable'));
      info = details;
      sources = found;
      const row = store.progress(videoId);
      resumeTo = store.resumeAt(row);
      show = info;
      const notes = [];
      const intro = introToSkip(resumeTo, info ? info.duration : 0);
      if (intro) { // never loaded, so the video buffers once
        kept.add(intro);
        skipped = intro.end - resumeTo;
        resumeTo = intro.end;
      } else if (resumeTo) notes.push(t('resuming', clock(resumeTo)));
      if (info) {
        subtitle = store.subtitleChoice(info.titleId).track || store.pref('subtitles');
        const tracks = info.subtitles.map(s => s.lang);
        const missing = missingSubtitle({ tracks, wanted: subtitle, spoken: info.spoken, styled: info.styledOnly });
        // Said once for a series.
        if (missing && missing !== missingSaid) {
          missingSaid = missing;
          notes.push(tracks.length ? t('subtitleMissing', t(missing), tracks.map(l => t(l)).join(t('comma'))) : t('noSubtitles'));
        }
      }
      if (notes.length) toast(notes.join('\n'), el);
      draw();
      use(pickQuality(sources, wanted));
      pickSubtitle(subtitle);
      api.sprites(videoId).then(s => { if (!stale()) sheets = s; }, () => {});
      if (info && info.series) {
        const [root, all] = await Promise.all([api.details(info.titleId).catch(() => info), api.episodes(info.titleId).catch(() => [])]);
        if (stale()) return;
        show = root;
        list = all;
        const i = list.findIndex(e => e.id === videoId);
        episode = list[i] || { id: videoId, s: info.season || 1, e: info.episode || 1, label: { first: info.episode || 1, last: info.episode || 1 } };
        next = i >= 0 ? list[i + 1] || null : null;
        draw();
      }
    } catch (e) {
      if (stale()) return;
      el.classList.remove('loading');
      clear(failure).appendChild(errorBox(e, () => open(videoId)));
    }
  }

  function draw() {
    clear(heading);
    const name = show ? local(show) : '';
    page.title = name;
    if (page.retitle) page.retitle();
    add(heading, [h('b', { dir: 'auto' }, name), episode && h('small', {}, t('season', episode.s) + ' · ' + episodeName(episode.label))]);
    clear(chips);
    const tracks = info ? info.subtitles : [];
    add(chips, [
      tracks.length > 0 && h('button', {
        class: 'chip sub-button', 'aria-haspopup': 'dialog', 'aria-label': t('subtitles') + ': ' + t(shownLanguage()), title: t('subtitles'), onclick: openPanel,
      }, t(shownLanguage())),
      source && select(t('quality'), sources.map(s => [String(s.height), qualityName(s.height)]), String(source.height), v => {
        auto = false;
        wanted = Number(v);
        resumeTo = video.currentTime || resumeTo;
        use(pickQuality(sources, wanted));
      }, 'chip'),
      select(t('speed'), ['0.5', '0.75', '1', '1.25', '1.5', '2'].map(s => [s, s + '×']), String(video.playbackRate), v => { video.playbackRate = video.defaultPlaybackRate = Number(v); }, 'chip'),
      select(t('screenFit'), ['fit', 'fill', 'stretch'].map(f => [f, t(f)]), fit, v => {
        fit = v;
        video.style.objectFit = { fit: 'contain', fill: 'cover', stretch: 'fill' }[v];
        place();
      }, 'chip')]);
    nextButton.hidden = !next;
    if ('mediaSession' in navigator && typeof MediaMetadata === 'function') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: name, artist: episode ? `${t('season', episode.s)} · ${episodeName(episode.label)}` : 'Cinemakom',
        artwork: show && show.poster ? [{ src: show.poster }] : [],
      });
    }
  }

  function use(s) {
    source = s;
    // What to try if this file fails: the same file from each CDN node
    // (one node often answers 503), then the next quality down.
    plan = api.onNodes(s.url);
    start(s.url);
    draw();
  }
  function start(url) {
    el.classList.add('loading');
    lastAt = 0;
    target = null;
    video.src = url;
    video.load();
    guard();
    if (shouldPlay) play();
  }
  function play() {
    shouldPlay = true;
    const p = video.play();
    // Browsers may want a tap first: the play button is on screen for it.
    if (p) p.catch(e => { if (e.name === 'NotAllowedError') { el.classList.remove('loading'); shouldPlay = false; clearTimeout(watchdog); wake(); } });
  }

  // ---- When it doesn't load ----

  let refreshed = 0;
  async function recover() {
    if (dead || !source) return;
    clearTimeout(watchdog);
    const mine = turn;
    if (video.currentTime > 0) resumeTo = video.currentTime;
    // First a fresh link (they expire), once a minute at most.
    if (Date.now() - refreshed > 60000) {
      refreshed = Date.now();
      el.classList.add('loading');
      try {
        const found = await api.streams(id);
        if (dead || mine !== turn) return;
        if (found.length) { sources = found; return use(pickQuality(sources, source.height)); }
      } catch (e) {
        if (dead || mine !== turn) return;
        if (e.kind !== 'server') { el.classList.remove('loading'); clear(failure).appendChild(errorBox(e, () => { clear(failure); refreshed = 0; recover(); })); return; }
      }
    }
    if (plan.length) return start(plan.shift());
    const lower = sources.find(s => s.height < source.height);
    if (!lower) return fail(t('playFailed'));
    toast(t('lowered', qualityName(source.height), qualityName(lower.height)), el);
    wanted = lower.height;
    use(lower);
  }
  // A silent connection raises no error, so a wait that long counts as one.
  function guard() {
    clearTimeout(watchdog);
    watchdog = setTimeout(recover, 20000);
  }
  function fail(text) {
    el.classList.remove('loading');
    clearTimeout(watchdog);
    clear(failure).appendChild(h('div', { class: 'message', role: 'alert' }, h('p', {}, text),
      h('button', { class: 'btn', onclick: () => { refreshed = 0; open(id); } }, t('retry'))));
  }
  function slowDown() {
    // On Automatic, three stops to load within two minutes lower the quality.
    const at = Date.now();
    stalls = stalls.filter(s => at - s < 120000).concat(at);
    const lower = source && sources.find(s => s.height < source.height);
    if (!auto || stalls.length < 3 || !lower) return;
    stalls = [];
    wanted = lower.height;
    resumeTo = video.currentTime;
    toast(t('loweredSlow', qualityName(lower.height)), el);
    use(lower);
  }

  // ---- Subtitles: the browser times them, we draw them (the same on every
  // device). In an iPhone's own full screen the system draws them. ----

  let written = null, delay = 0, direction = 'auto';
  let lines = []; // every cue as the file has it: { cue, start, end, text, out }

  function setSubtitle(text) {
    if (trackEl) { trackEl.remove(); trackEl = null; }
    if (blob) { URL.revokeObjectURL(blob); blob = ''; }
    textTrack = null;
    lines = [];
    clear(cues);
    if (!text) return;
    written = writtenDirection(text);
    blob = URL.createObjectURL(new Blob([text], { type: 'text/vtt' }));
    trackEl = h('track', { kind: 'subtitles', src: blob, srclang: subtitle, label: t(subtitle) });
    video.appendChild(trackEl);
    textTrack = trackEl.track;
    const mine = textTrack;
    trackEl.addEventListener('load', () => {
      if (mine !== textTrack) return;
      lines = Array.from(mine.cues, cue => ({ cue, start: cue.startTime, end: cue.endTime, text: cue.text, out: false }));
      applyCues();
    });
    mine.addEventListener('cuechange', () => { if (mine === textTrack && lines.length) drawCues(Array.from(mine.activeCues || [])); });
    textTrack.mode = video.webkitDisplayingFullscreen ? 'showing' : 'hidden';
  }
  // The delay and the direction go into the browser's own cues, always worked
  // out from the file's, so the iPhone's system player has them too.
  function applyCues() {
    for (const line of lines) {
      const { cue } = line, at = shifted(line.start, line.end, delay);
      if (at) {
        if (cue.startTime !== at.start) cue.startTime = at.start;
        if (cue.endTime !== at.end) cue.endTime = at.end;
        if (line.as !== direction) { // the slow part, so not at every step of Sync
          line.as = direction;
          cue.text = prepareCue(line.text, written, direction);
        }
      }
      if (at && line.out) textTrack.addCue(cue);
      if (!at && !line.out) textTrack.removeCue(cue);
      line.out = !at;
    }
    redrawCues();
  }
  // The browser may not look at its cues again while the video is paused.
  function redrawCues() {
    const at = video.currentTime;
    drawCues(lines.filter(l => !l.out && l.cue.startTime <= at && at < l.cue.endTime).map(l => l.cue));
  }
  function drawCues(active) {
    clear(cues);
    for (const cue of active) cues.appendChild(h('p', {}, h('span', {}, cue.getCueAsHTML ? cue.getCueAsHTML() : cue.text)));
    place();
  }
  async function pickSubtitle(lang) {
    const mine = turn;
    const track = info && info.subtitles.find(s => s.lang === lang);
    setSubtitle(null);
    delay = 0;
    direction = 'auto';
    if (!track) return;
    delay = store.subtitleDelay(id, lang);
    direction = store.subtitleChoice(info.titleId).directions[lang] || 'auto';
    try {
      const text = await api.subtitleText(track);
      if (!dead && mine === turn && subtitle === lang) setSubtitle(text);
    } catch (e) {
      if (!dead && mine === turn) toast(t('subtitlesFailed'), el);
    }
  }

  // How the lines look, and where they sit: clear of the controls and of what
  // is on offer.
  function styleCues() {
    const box = store.pref('subtitleBackground') === 'box';
    cues.className = `cues size-${store.pref('subtitleSize')} color-${store.pref('subtitleColor')}${box ? ' box' : ''} at-${store.pref('subtitlePosition')}`;
    place();
  }
  function place() {
    const all = el.getBoundingClientRect();
    if (!all.height) return;
    const shape = fit === 'fit' && video.videoHeight ? video.videoWidth / video.videoHeight : 0;
    const picture = shape ? Math.min(all.height, all.width / shape) : all.height;
    cues.style.setProperty('--high', (all.height - picture) / 2 + picture * 0.2 + 'px');
    cues.style.bottom = cues.style.fontSize = cues.style.right = '';
    const shown = !el.classList.contains('idle'), offered = offer.firstChild && offer.getBoundingClientRect();
    if (!shown && !offered) return;
    const up = y => all.bottom - y;
    const own = getComputedStyle(cues), font = parseFloat(own.fontSize);
    const ceiling = shown ? up(playButton.getBoundingClientRect().bottom) - 8 : Infinity;
    const above = (floor, tall) => placeCues({
      base: parseFloat(own.bottom), floor, ceiling, font, tall, box: cues.classList.contains('box'),
    });
    const overBar = () => up(bottomBar.getBoundingClientRect().top) + (all.height > 430 ? 12 : 4);
    let floor = offered ? up(offered.top) + 12 : overBar();
    let to = above(floor);
    // A phone held sideways has no room between the play button and an offer:
    // the lines go beside the offer, which is always on the right.
    if (offered && !to.fits) {
      floor = overBar();
      to = above(floor);
      cues.style.right = all.right - offered.left + 12 + 'px';
    }
    const put = () => {
      cues.style.bottom = to.bottom + 'px';
      cues.style.fontSize = to.font + 'px';
    };
    put();
    if (cues.offsetHeight <= ceiling - to.bottom + 1) return;
    // Long lines wrapped to more than two: come down, and if that isn't enough,
    // take the largest text that fits. Smaller text wraps less, so each size
    // has to be tried.
    let large = to.font, small = Math.min(12, large);
    to = above(floor, cues.offsetHeight / to.font);
    if (!to.fits) {
      const fitsAt = size => {
        cues.style.fontSize = size + 'px';
        return cues.offsetHeight <= ceiling - floor + 1;
      };
      if (!fitsAt(large)) {
        large = Math.ceil(large) - 1;
        while (small < large) {
          const middle = Math.ceil((small + large) / 2);
          if (fitsAt(middle)) small = middle; else large = middle - 1;
        }
        large = small;
      }
      to = { bottom: floor, font: large };
    }
    put();
  }

  // ---- The subtitle menu ----

  let panel = null;
  const shownLanguage = () => (info && info.subtitles.some(s => s.lang === subtitle) ? subtitle : 'off');
  function openPanel() {
    if (!info) return; // the next episode is still loading
    el.classList.add('menu-open');
    panel = subtitlePanel({
      languages: info.subtitles.map(s => s.lang),
      language: shownLanguage, delay: () => delay, direction: () => direction,
      onLanguage(lang) {
        subtitle = lang;
        store.saveSubtitleChoice(info.titleId, { track: lang });
        pickSubtitle(lang);
        draw();
      },
      onLook: styleCues,
      onDelay(tenths) {
        store.saveSubtitleDelay(id, subtitle, tenths);
        delay = store.subtitleDelay(id, subtitle);
        applyCues();
      },
      onDirection(to) {
        direction = to;
        store.saveSubtitleChoice(info.titleId, { direction: [subtitle, to] });
        applyCues();
      },
      onClose: () => closePanel(true),
    });
    el.appendChild(panel);
    panel.querySelector('select').focus();
    wake();
  }
  function closePanel(refocus) {
    if (!panel) return;
    panel.remove();
    panel = null;
    el.classList.remove('menu-open');
    const button = chips.querySelector('.sub-button');
    if (refocus && button) button.focus();
    wake();
  }
  // Keys while the menu is open: Back and Esc close it, Tab stays in it.
  function panelKey(e) {
    if (e.key === 'Escape' || e.keyCode === 10009 || e.keyCode === 461) closePanel(true);
    else if (e.key === 'Tab') {
      const all = [...panel.querySelectorAll('button, select')].filter(x => !x.disabled && x.offsetWidth);
      const i = all.indexOf(document.activeElement);
      all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // ---- Controls ----

  function toggle() {
    if (video.paused) play(); else { shouldPlay = false; video.pause(); }
    wake();
  }
  function jump(by) { seekTo(video.currentTime + by); }
  function seekTo(s) {
    if (!(video.duration > 0)) return;
    const intro = s > video.currentTime && introToSkip(s, video.duration);
    if (intro) { kept.add(intro); s = intro.end; }
    quiet = false;
    video.currentTime = Math.min(Math.max(0, s), video.duration - 1);
    wake();
  }
  function playNext() {
    if (!next) return;
    save();
    shouldPlay = true;
    const to = next.id;
    // In place, so full screen stays; Back still leaves the player.
    page.replacePath('/watch/' + to);
    video.pause();
    open(to);
  }
  const fullElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  function fullScreen() {
    if (fullElement()) return void (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    const ask = el.requestFullscreen || el.webkitRequestFullscreen;
    // A browser can have the method and still refuse it to anything but a video.
    const allowed = ask && (document.fullscreenEnabled || document.webkitFullscreenEnabled);
    if (!allowed && video.webkitEnterFullscreen) return void videoFullScreen();
    if (!ask) return;
    const p = ask.call(el);
    if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}), () => {});
  }
  // The video's own full screen throws until the video has loaded.
  let fullOnLoad = false;
  function videoFullScreen() {
    fullOnLoad = !video.readyState;
    if (fullOnLoad) return;
    try { video.webkitEnterFullscreen(); } catch (e) { /* refused: stay in the page */ }
  }
  function setIdle(idle) {
    if (el.classList.contains('idle') === idle) return;
    el.classList.toggle('idle', idle);
    place();
  }
  function wake() {
    setIdle(false);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      const menu = document.activeElement && document.activeElement.tagName === 'SELECT';
      if (!video.paused && !menu && !dragging && !panel) setIdle(true);
    }, 3000);
  }
  const save = () => {
    if (!show || !(video.duration > 0) || video.currentTime < 1 || el.classList.contains('loading')) return;
    // A short look at something already watched doesn't un-watch it.
    const old = store.progress(id);
    if (old && old.done && video.currentTime < 30 + skipped) return;
    if (show.series && !episode) return;
    store.saveProgress(show, show.series ? episode : null, video.currentTime, video.duration, next);
    savedAt = Date.now();
  };

  let dragging = false;
  const paint = () => {
    const d = video.duration || 0, at = dragging ? Number(seek.value) : video.currentTime;
    if (!dragging) seek.value = at;
    played.style.width = (d ? 100 * at / d : 0) + '%';
    now.textContent = clock(at);
    left.textContent = '-' + clock(d - at);
    seek.setAttribute('aria-valuetext', clock(at));
    const b = video.buffered;
    let end = 0;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= video.currentTime + 1 && b.end(i) > end) end = b.end(i);
    buffered.style.width = (d ? 100 * end / d : 0) + '%';
  };
  const showPreview = (x, s) => {
    const n = Math.floor(s / 10), sheet = sheets && sheets[Math.floor(n / 100)], frame = n % 100;
    const pic = preview.firstChild;
    const has = sheet && sheet.url && Math.floor(frame / 10) < sheet.rows;
    pic.hidden = !has;
    if (has) {
      pic.style.backgroundImage = `url("${sheet.url}")`;
      pic.style.backgroundPosition = `${-120 * (frame % 10)}px ${-68 * Math.floor(frame / 10)}px`;
    }
    preview.lastChild.textContent = clock(s);
    preview.style.left = Math.min(Math.max(x, 60), bar.clientWidth - 60) + 'px';
    preview.classList.add('on');
  };
  const previewAt = s => showPreview(bar.clientWidth * s / (video.duration || 1), s);
  bar.addEventListener('mousemove', e => {
    if (!(video.duration > 0)) return;
    const r = bar.getBoundingClientRect();
    showPreview(e.clientX - r.left, Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * video.duration);
  });
  bar.addEventListener('mouseleave', () => preview.classList.remove('on'));
  const slide = () => { dragging = true; previewAt(Number(seek.value)); paint(); wake(); };
  const letGo = () => { dragging = false; preview.classList.remove('on'); };
  seek.addEventListener('input', slide);
  seek.addEventListener('change', () => { letGo(); seekTo(Number(seek.value)); });
  // Safari on iPhone and iPad drags a range input only by its thumb. Here a
  // finger can start anywhere on the bar.
  const finger = e => {
    if (!(video.duration > 0) || !e.cancelable) return;
    e.preventDefault();
    const r = bar.getBoundingClientRect();
    seek.value = Math.min(1, Math.max(0, (e.targetTouches[0].clientX - r.left) / r.width)) * video.duration;
    slide();
  };
  seek.addEventListener('touchstart', finger, { passive: false });
  seek.addEventListener('touchmove', finger, { passive: false });
  seek.addEventListener('touchend', e => {
    if (!dragging || e.targetTouches.length) return;
    if (e.cancelable) e.preventDefault(); // no click after it, which would seek again
    letGo();
    seekTo(Number(seek.value));
  });
  // The system took the touch (a call, a gesture of its own): stay where we were.
  seek.addEventListener('touchcancel', () => { letGo(); paint(); wake(); });

  video.volume = store.pref('volume');
  const paintVolume = () => {
    volume.value = video.muted ? 0 : video.volume;
    clear(muteButton).appendChild(icon(video.muted || !video.volume ? 'muted' : 'volume'));
  };
  volume.addEventListener('input', () => { video.volume = Number(volume.value); video.muted = false; });
  volume.addEventListener('change', () => store.setPref('volume', video.volume || 1));
  video.addEventListener('volumechange', paintVolume);
  paintVolume();
  // An iPhone takes a new volume and drops it a moment later: only its buttons
  // change it. Mute works everywhere.
  let volumeWorks = true;
  const probe = h('video');
  probe.volume = 0.5;
  setTimeout(() => {
    volumeWorks = probe.volume === 0.5;
    el.classList.toggle('fixed-volume', !volumeWorks);
  }, 100);

  // ---- Intros ----

  // The ones to leave alone: already skipped once, or gone back into.
  const kept = new Set();
  let lastAt = 0, target = null; // where it played last, and a seek still under way
  let skipped = 0; // seconds of this video that weren't watched
  let quiet = false; // the next 'playing' comes from a skip, not from the viewer
  const introAt = at => (info ? info.intros.find(r => at >= r.start && at < r.end) : null);
  // The intro to skip at `at`. Never one that runs to the end of the file.
  function introToSkip(at, duration) {
    const r = skipsIntros && introAt(at);
    return r && !kept.has(r) && r.end < duration - 2 ? r : null;
  }
  // Going back into an intro plays it; going back to before it, it is skipped
  // again. The system's own controls come through here too.
  function wentBack() {
    const at = video.currentTime, from = target === null ? lastAt : target;
    target = at;
    if (!info || at > from - 0.25) return;
    for (const r of info.intros) if (at < r.start) kept.delete(r); else if (at < r.end) kept.add(r);
  }

  let offered = '';
  function offers() {
    const at = video.currentTime, d = video.duration;
    const intro = info && info.intros.find(r => at >= r.start && at < r.end - 1);
    const want = intro ? 'intro' : next && d - at < 30 ? 'next' : '';
    if (want === offered && (want === '') === !offer.firstChild) return;
    offered = want;
    clear(offer);
    if (want === 'intro') offer.appendChild(h('button', { class: 'btn', onclick: () => seekTo(intro.end) }, t('skipIntro')));
    if (want === 'next') offer.appendChild(h('button', { class: 'btn primary', onclick: playNext }, icon('skip'), t('nextEpisode')));
    place(); // subtitles move above the button
  }

  const on = (name, run) => video.addEventListener(name, run);
  on('loadedmetadata', () => {
    // Sound without a picture: a browser that can't decode this file (HEVC).
    if (!video.videoHeight) { plan = []; refreshed = Date.now(); return void recover(); }
    seek.max = video.duration;
    if (resumeTo) video.currentTime = Math.min(resumeTo, video.duration - 1);
    paint();
    place();
    if (fullOnLoad) videoFullScreen();
  });
  on('timeupdate', () => {
    if (!video.readyState) return; // one comes as the last file is let go
    if (!video.seeking && !video.paused) { el.classList.remove('loading'); clearTimeout(watchdog); }
    // A few good seconds: the next failure starts from the top again.
    if (!steadyFrom) steadyFrom = video.currentTime;
    if (video.currentTime - steadyFrom > 5 && source) { resumeTo = 0; plan = api.onNodes(source.url); }
    if (!el.classList.contains('idle')) paint();
    if (!video.seeking) {
      const intro = introToSkip(video.currentTime, video.duration);
      if (intro) { // the controls stay hidden
        kept.add(intro);
        skipped += intro.end - video.currentTime;
        quiet = true;
        video.currentTime = intro.end;
      }
      lastAt = video.currentTime;
    }
    offers();
    if (!video.paused && Date.now() - savedAt > 10000) save();
  });
  on('progress', () => { if (el.classList.contains('loading') && !video.paused) guard(); });
  on('waiting', () => {
    el.classList.add('loading');
    steadyFrom = 0;
    guard();
    if (!video.seeking && video.currentTime > 5 && Date.now() - soughtAt > 4000) slowDown();
  });
  let soughtAt = 0;
  on('seeking', () => { wentBack(); soughtAt = Date.now(); steadyFrom = 0; });
  on('seeked', () => { target = null; lastAt = video.currentTime; });
  on('canplay', () => { el.classList.remove('loading'); clearTimeout(watchdog); });
  on('playing', () => {
    el.classList.remove('loading');
    clearTimeout(watchdog);
    if (!quiet) wake();
    quiet = false;
  });
  const paintPlay = () => {
    clear(playButton).appendChild(icon(video.paused ? 'play' : 'pause'));
    playButton.setAttribute('aria-label', t(video.paused ? 'play' : 'pause'));
    playButton.title = t(video.paused ? 'play' : 'pause');
  };
  on('play', paintPlay);
  on('pause', () => { paintPlay(); save(); wake(); });
  on('error', () => { if (video.getAttribute('src')) recover(); });
  on('ended', () => {
    save();
    if (next) playNext(); else { shouldPlay = false; wake(); }
  });
  on('webkitbeginfullscreen', () => { if (textTrack) textTrack.mode = 'showing'; clear(cues); });
  on('webkitendfullscreen', () => { if (textTrack) textTrack.mode = 'hidden'; redrawCues(); });

  // A tap shows the controls and a double tap at a side jumps; a click pauses
  // and a double click fills the screen.
  let tapAt = 0, tapX = 0, touched = 0;
  const surface = e => e.target === video || e.target.classList.contains('shade') || e.target.classList.contains('player-mid');
  // With the menu open, a tap or a click outside only closes it.
  const outside = e => panel && !panel.contains(e.target);
  el.addEventListener('click', e => {
    if (!outside(e)) return;
    e.stopPropagation();
    e.preventDefault();
    closePanel(true);
  }, true);
  el.addEventListener('touchend', e => {
    if (outside(e)) {
      touched = Date.now();
      if (e.cancelable) e.preventDefault();
      return closePanel(true);
    }
    if (!surface(e)) { touched = 0; wake(); return; }
    touched = Date.now();
    const x = e.changedTouches[0].clientX, w = el.clientWidth;
    const twice = touched - tapAt < 300 && Math.abs(x - tapX) < 80;
    tapAt = touched; tapX = x;
    // The tap is handled here. Without this, the click that follows it lands
    // on whatever control the tap has just revealed under the finger.
    if (e.cancelable) e.preventDefault();
    if (twice && x < w * 0.4) jump(-step);
    else if (twice && x > w * 0.6) jump(step);
    else if (el.classList.contains('idle') || video.paused) wake();
    else setIdle(true);
  });
  el.addEventListener('click', e => { if (surface(e) && Date.now() - touched > 700) toggle(); });
  el.addEventListener('dblclick', e => { if (surface(e) && Date.now() - touched > 700) fullScreen(); });
  el.addEventListener('mousemove', () => { if (Date.now() - touched > 700) wake(); });
  el.addEventListener('focusin', wake);

  function key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (panel) return panelKey(e);
    const tag = e.target.tagName;
    const hidden = el.classList.contains('idle');
    const code = e.code || '', k = e.key;
    if (tag === 'SELECT') return;
    let used = true;
    if (k === 'MediaPlayPause' || k === 'MediaPlay' || k === 'MediaPause' || code === 'KeyK') toggle();
    else if ((k === ' ' || k === 'Enter') && (hidden || tag !== 'BUTTON')) toggle();
    else if (k === 'ArrowLeft' && (hidden || tag !== 'BUTTON' || !document.body.classList.contains('tv')) && e.target !== volume) jump(-step);
    else if (k === 'ArrowRight' && (hidden || tag !== 'BUTTON' || !document.body.classList.contains('tv')) && e.target !== volume) jump(step);
    else if ((k === 'ArrowUp' || k === 'ArrowDown') && volumeWorks && !document.body.classList.contains('tv') && e.target !== volume) {
      video.muted = false;
      video.volume = Math.min(1, Math.max(0, video.volume + (k === 'ArrowUp' ? 0.05 : -0.05)));
      wake();
    } else if (code === 'KeyF') fullScreen();
    else if (code === 'KeyM') video.muted = !video.muted;
    else if (code === 'KeyN' && next) playNext();
    else if (k === 'Escape' && !fullElement()) window.goBack();
    else { used = false; wake(); }
    if (used) { e.preventDefault(); e.stopPropagation(); }
  }
  const leaving = () => { if (document.hidden) save(); };
  document.addEventListener('keydown', key, true);
  document.addEventListener('visibilitychange', leaving);
  window.addEventListener('pagehide', save);
  window.addEventListener('resize', place);
  const mediaActions = [];
  if ('mediaSession' in navigator) {
    for (const [name, run] of [['play', play], ['pause', () => video.pause()], ['seekbackward', () => jump(-10)], ['seekforward', () => jump(10)], ['nexttrack', () => playNext()]]) {
      try {
        navigator.mediaSession.setActionHandler(name, run);
        mediaActions.push(name);
      } catch (e) { /* not on this browser */ }
    }
  }

  page.destroy = () => {
    save();
    dead = true;
    turn++;
    clearTimeout(watchdog); clearTimeout(hideTimer);
    document.removeEventListener('keydown', key, true);
    document.removeEventListener('visibilitychange', leaving);
    window.removeEventListener('pagehide', save);
    window.removeEventListener('resize', place);
    if (fullElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    setSubtitle(null);
    video.pause();
    video.removeAttribute('src'); // stops the download and frees the decoder
    video.load();
    if ('mediaSession' in navigator) {
      for (const name of mediaActions) navigator.mediaSession.setActionHandler(name, null);
      navigator.mediaSession.metadata = null;
    }
  };
  page.show = () => { el.focus({ preventScroll: true }); place(); };
  styleCues();
  open(firstId);
  return page;
}
