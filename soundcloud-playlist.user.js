// ==UserScript==
// @name         SoundCloud Playlist Hearts & Sort
// @namespace    https://on10.com/dj-booth
// @version      1.1.1
// @author       Gabriel Serafini
// @license      MIT
// @homepageURL  https://github.com/gserafini/soundcloud-playlist-hearts-sort-userscript
// @supportURL   https://github.com/gserafini/soundcloud-playlist-hearts-sort-userscript/issues
// @downloadURL  https://raw.githubusercontent.com/gserafini/soundcloud-playlist-hearts-sort-userscript/main/soundcloud-playlist.user.js
// @updateURL    https://raw.githubusercontent.com/gserafini/soundcloud-playlist-hearts-sort-userscript/main/soundcloud-playlist.user.js
// @description  Always-visible track likes and full-playlist sorting by plays, likes or duration.
// @match        https://soundcloud.com/*
// @run-at       document-start
// @grant        none
// @sandbox      raw
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  const listSelector = '.listenDetails__trackList .trackList__list';
  const rowSelector = '.trackList__item';
  const heartClass = 'sg-sc-heart';
  const trackStats = new Map();
  const playlistSizes = new Map();
  const format = new Intl.NumberFormat('en-US');
  let current;
  let framePending = false;
  let deniedAt = 0;

  function permalink(url) {
    if (!url) return '';
    try {
      return new URL(url, location.origin).pathname.replace(/\/$/, '');
    } catch {
      return '';
    }
  }

  // Keep only public engagement counts, durations and paths from data SoundCloud already
  // loaded. No API keys, account tokens or additional API requests are needed.
  function remember(data) {
    if (Array.isArray(data)) {
      data.forEach(remember);
      return;
    }
    if (!data || typeof data !== 'object') return;
    if (Array.isArray(data.tracks)) {
      const key = permalink(data.permalink_url);
      if (key && Number.isInteger(data.track_count)) {
        playlistSizes.set(key, data.track_count);
      }
      data.tracks.forEach(remember);
      return;
    }
    const key = permalink(data.permalink_url);
    if (!key) return;
    const plays = Number.isFinite(data.playback_count) ? data.playback_count : undefined;
    const likes = Number.isFinite(data.likes_count) ? data.likes_count : undefined;
    // Preview-only tracks report the 30-second clip as `duration`; `full_duration` is the real length.
    const length = data.full_duration > 0 ? data.full_duration : data.duration;
    const duration = Number.isFinite(length) && length >= 0 ? length : undefined;
    if ('playback_count' in data || 'likes_count' in data || 'duration' in data) {
      const previous = trackStats.get(key) || {};
      trackStats.set(key, {
        plays: 'playback_count' in data ? plays : previous.plays,
        likes: 'likes_count' in data ? likes : previous.likes,
        duration: 'duration' in data ? duration : previous.duration,
      });
    }
  }

  function readHydration() {
    const hydration = window.__sc_hydration;
    if (Array.isArray(hydration)) {
      hydration.filter(item => item.hydratable === 'playlist').forEach(item => remember(item.data));
    }
  }

  // SoundCloud also loads track batches and playlists during in-page navigation.
  // Observe those ordinary responses without changing headers or sending requests.
  const nativeSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', () => {
      try {
        const url = new URL(this.responseURL);
        if (url.hostname !== 'api-v2.soundcloud.com' ||
            !/^\/(?:tracks(?:\/\d+)?|playlists\/\d+|resolve)\/?$/.test(url.pathname)) return;
        if (this.status === 403 || this.status === 429) {
          // Only the batch and playlist requests fill the list. One blocked track must not stop a sort.
          if (/^\/(?:tracks|playlists\/\d+)\/?$/.test(url.pathname)) deniedAt = Date.now();
          return;
        }
        if (this.status < 200 || this.status >= 300) return;
        const data = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
        remember(data);
        schedule();
      } catch {
        // Other response types are irrelevant to playlist sorting.
      }
    }, { once: true });
    return nativeSend.apply(this, args);
  };

  function addStyles() {
    if (document.getElementById('sg-sc-style')) return;
    const style = document.createElement('style');
    style.id = 'sg-sc-style';
    style.textContent = `
      .listenDetails__trackList .trackItem__numberWrapper { min-width:42px; flex-shrink:0; text-align:right; }
      .sg-sc-heart {
        display:inline-flex; align-items:center; justify-content:center;
        width:24px; height:22px; margin:0 5px 0 0; padding:0;
        vertical-align:middle; border:0; background:transparent;
        color:#8b8b8b; cursor:pointer; border-radius:4px;
      }
      .sg-sc-heart svg { width:17px; height:17px; fill:none; stroke:currentColor; stroke-width:1.7; }
      .sg-sc-heart[aria-pressed="true"] { color:#e63848; }
      .sg-sc-heart[aria-pressed="true"] svg { fill:currentColor; stroke:currentColor; }
      .sg-sc-heart:hover { background:rgba(128,128,128,.13); }
      .sg-sc-heart:focus-visible, .sg-sc-sort button:focus-visible {
        outline:2px solid #e63848; outline-offset:2px;
      }
      .sg-sc-sort {
        display:flex; flex-wrap:wrap; align-items:center; gap:8px;
        padding:10px 16px; font-size:12px; border-bottom:1px solid rgba(128,128,128,.22);
      }
      .sg-sc-sort button {
        font:inherit; color:inherit; background:transparent; border:1px solid rgba(128,128,128,.55);
        border-radius:4px; padding:5px 8px; cursor:pointer; white-space:nowrap;
      }
      .sg-sc-sort button:hover { background:rgba(128,128,128,.12); }
      .sg-sc-sort button[aria-pressed="true"] { background:rgba(128,128,128,.22); border-color:currentColor; font-weight:600; }
      .sg-sc-sort [role="status"] { opacity:.75; }
      .trackList__list[data-sg-sc-sort] { display:flex; flex-direction:column; }
      .trackList__list[data-sg-sc-sort] .trackItem__playCount { display:none; }
      .sg-sc-count { white-space:nowrap; font-size:12px; opacity:.75; margin-left:8px; }
      .trackItem:hover .sg-sc-count { display:none; }
      .sg-sc-progress {
        position:fixed; bottom:80px; left:50%; transform:translateX(-50%);
        z-index:10000; display:flex; align-items:center; gap:14px;
        background:#242424; color:#fff; padding:12px 16px; border-radius:8px;
        box-shadow:0 3px 16px #0005; font:13px/1.4 system-ui,sans-serif;
      }
      .sg-sc-progress button { border:1px solid #aaa; border-radius:4px; background:transparent; color:inherit; padding:5px 10px; cursor:pointer; }
    `;
    (document.head || document.documentElement).append(style);
  }

  function nativeHeart(row) {
    return row.querySelector('.trackItem__actions .sc-button-like');
  }

  function showHeart(row) {
    const content = row.querySelector('.trackItem__content');
    const native = nativeHeart(row);
    if (!content || !native) return;
    let button = content.querySelector('.' + heartClass);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = heartClass;
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.1 12.7C-1.5 7.1 6.4 1 12 7c5.6-6 13.5.1 7.9 5.7Z"/></svg>';
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        nativeHeart(row)?.click();
      });
      content.prepend(button);
    }
    const label = native.getAttribute('aria-label') || native.title || '';
    const liked = native.classList.contains('sc-button-selected') ||
      native.getAttribute('aria-pressed') === 'true' || /^(unlike|liked|remove (?:from )?likes)/i.test(label);
    const pressed = String(liked);
    if (button.getAttribute('aria-pressed') !== pressed) {
      button.setAttribute('aria-pressed', pressed);
      const description = liked ? 'Unlike track' : 'Like track';
      button.setAttribute('aria-label', description);
      button.title = description;
    }
  }

  function rows(list) {
    return [...list.children].filter(row => row.matches(rowSelector));
  }

  function trackValue(row, mode) {
    const key = permalink(row.querySelector('.trackItem__trackTitle')?.getAttribute('href'));
    return trackStats.get(key)?.[mode];
  }

  function formatDuration(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const remainder = String(seconds % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
  }

  function clearOrder(state) {
    delete state.list.dataset.sgScSort;
    for (const row of rows(state.list)) {
      row.style.removeProperty('order');
      row.querySelector('.sg-sc-count')?.remove();
    }
  }

  function applyOrder(state, mode) {
    const ordered = rows(state.list).map((row, index) => ({
      row, index, value: trackValue(row, mode),
    }));
    const ascending = mode === 'duration' && state.durationAscending;
    const missingValue = ascending ? Infinity : -Infinity;
    ordered.sort((a, b) => {
      const difference = (a.value ?? missingValue) - (b.value ?? missingValue);
      return (ascending ? difference : -difference) || a.index - b.index;
    });
    // Keep SoundCloud's actual row elements and native playback model intact.
    // Visual ordering leaves all of their controls and event handlers in place.
    ordered.forEach(({ row, value }, rank) => {
      if (row.style.order !== String(rank)) row.style.order = String(rank);
      const additional = row.querySelector('.trackItem__additional');
      if (!additional) return;
      let stat = additional.querySelector('.sg-sc-count');
      if (!stat) {
        stat = document.createElement('span');
        stat.className = 'sg-sc-count';
        additional.prepend(stat);
      }
      const text = mode === 'duration'
        ? (value === undefined ? '— duration' : formatDuration(value))
        : (value === undefined ? '—' : format.format(value)) + ' ' + mode;
      if (stat.textContent !== text) stat.textContent = text;
    });
    state.list.dataset.sgScSort = mode;
    const missing = ordered.filter(item => item.value === undefined).length;
    const noun = mode === 'duration' ? (missing === 1 ? 'duration' : 'durations') : 'counts';
    const status = format.format(ordered.length) + ' tracks' +
      (missing ? ' · ' + missing + ' ' + noun + ' unavailable' : '');
    if (state.status.textContent !== status) state.status.textContent = status;
  }

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  function setMode(state, mode) {
    state.mode = mode;
    for (const [value, button] of state.buttons) {
      button.setAttribute('aria-pressed', String(value === mode));
    }
    const duration = state.buttons.get('duration');
    duration.textContent = mode === 'duration' ? (state.durationAscending ? 'Duration ↑' : 'Duration ↓') : 'Duration';
    duration.title = mode === 'duration' && !state.durationAscending ? 'Sort shortest first' : 'Sort longest first';
  }

  async function sortPlaylist(state, mode, ascending = false) {
    const run = ++state.run;
    state.durationAscending = ascending;
    setMode(state, mode);
    clearOrder(state);
    state.status.textContent = '';
    state.progress?.remove();
    state.progress = null;
    // Loading scrolls the page. Whatever interrupts it goes back to where the first sort began.
    const interrupted = state.returnTo;
    state.returnTo = null;
    if (mode === 'original') {
      if (interrupted) window.scrollTo(interrupted);
      return;
    }

    const wrapper = state.list.closest('.trackList');
    const stillCurrent = () => current === state && state.run === run && state.list.isConnected;
    const scroll = interrupted || { left: window.scrollX, top: window.scrollY, behavior: 'instant' };
    const startedAt = Date.now();
    let scrolled = Boolean(interrupted);
    let progress;
    try {
      let loader = wrapper?.querySelector(':scope > .loading');
      if (loader) {
        progress = document.createElement('div');
        progress.className = 'sg-sc-progress';
        const message = document.createElement('span');
        message.setAttribute('role', 'status');
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'Cancel';
        cancel.addEventListener('click', () => sortPlaylist(state, 'original'));
        progress.append(message, cancel);
        document.body.append(progress);
        state.progress = progress;
        while (loader && stillCurrent()) {
          const before = rows(state.list).length;
          const total = playlistSizes.get(state.path);
          message.textContent = 'Loading playlist… ' + format.format(before) +
            (total ? ' / ' + format.format(total) : ' tracks');
          scrolled = true;
          state.returnTo = scroll;
          loader.scrollIntoView({ behavior: 'instant', block: 'end' });
          const deadline = Date.now() + 15000;
          while (stillCurrent() && rows(state.list).length === before &&
                 wrapper.querySelector(':scope > .loading')) {
            if (deniedAt >= startedAt) {
              throw new Error('SoundCloud stopped loading tracks.');
            }
            if (Date.now() >= deadline) {
              throw new Error('Track loading timed out.');
            }
            await sleep(100);
          }
          loader = wrapper.querySelector(':scope > .loading');
        }
      }
      if (!stillCurrent()) return;
      readHydration();
      applyOrder(state, mode);
    } catch (error) {
      if (!stillCurrent()) return;
      setMode(state, 'original');
      clearOrder(state);
      state.status.textContent = error.message + ' Scroll normally and try again.';
    } finally {
      progress?.remove();
      if (stillCurrent()) {
        state.progress = null;
        state.returnTo = null;
        if (scrolled) window.scrollTo(scroll);
      }
    }
  }

  function createToolbar(list, path) {
    const controls = document.createElement('div');
    controls.className = 'sg-sc-sort';
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', 'Sort tracks');
    const label = document.createElement('span');
    label.textContent = 'Sort tracks';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const buttons = new Map();
    const state = { list, path, controls, buttons, status, run: 0, progress: null, returnTo: null };
    controls.append(label);
    for (const [value, name] of [
      ['original', 'Original order'], ['plays', 'Most played'], ['likes', 'Most liked'], ['duration', 'Duration'],
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.addEventListener('click', () => {
        const ascending = value === 'duration' && state.mode === 'duration' && !state.durationAscending;
        sortPlaylist(state, value, ascending);
      });
      buttons.set(value, button);
      controls.append(button);
    }
    setMode(state, 'original');
    controls.append(status);
    list.before(controls);
    return state;
  }

  function sync() {
    framePending = false;
    const path = permalink(location.href);
    const list = document.querySelector(listSelector);
    if (current && (current.list !== list || current.path !== path)) {
      ++current.run;
      clearOrder(current);
      current.controls.remove();
      current.progress?.remove();
      current = null;
    }
    if (!list || !/\/sets\/[^/]+/.test(path)) return;
    addStyles();
    readHydration();
    if (!current) current = createToolbar(list, path);
    for (const row of rows(list)) showHeart(row);
    if (list.dataset.sgScSort) applyOrder(current, list.dataset.sgScSort);
  }

  function schedule() {
    if (!framePending) {
      framePending = true;
      requestAnimationFrame(sync);
    }
  }

  function start() {
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'aria-label', 'aria-pressed', 'title'],
    });
    window.addEventListener('popstate', schedule);
    schedule();
  }

  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
