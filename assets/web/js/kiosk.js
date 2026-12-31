// Kiosk mode for wall tablets: the browser always shows one dashboard, chosen once in Settings, without the dashboard
// menu or the Settings button. It asks the browser to keep the screen on, stray touches don't select or zoom, and a
// tablet left alone goes back to its dashboard. A screen given idle minutes in the app's settings may sleep once it
// wasn't touched for that long: the browser no longer keeps it on, and the device's own Auto-Lock does the rest. A flow can
// let it sleep at once, or keep it on for a while whatever the idle minutes. Pressing and holding the
// dashboard name asks to unlock Settings (approved in the Homey app).
// Turned on per browser in Settings, or for one address with ?kiosk (and ?dashboard=… to pick the dashboard).

import { $ } from './dom.js';
import { STORAGE_KEY, params, state } from './state.js';

const KIOSK_KEY = `${STORAGE_KEY}:kiosk`;
const IDLE_RESET = 2 * 60 * 1000;
const HOLD_FOR_SETTINGS = 1500;
const SLEEP_CHECK = 10_000;
const LIVE_AFTER_WAKE = 60_000;

let kiosk = null; // { home: dashboard id } while on
let wakeLock = null;
let requestingWakeLock = false;
let lastTouch = Date.now();
let lastRealTouch = Date.now(); // Only by hand; lastTouch is also moved on by flows and by going back to the dashboard.
let maySleep = false; // Let go by the idle time or a flow, until a touch or a new highlight.
let keptUntil = 0; // A flow keeps the screen on until then, whatever maySleep says; that counts again afterwards. 0: none does.
let cardRanAt = 0; // When a card about that was last announced, on performance.now()'s clock.
let camerasRest = false;
let restTimer = null;
let highlightedAt = 0;
let isHighlighted = () => false;

// Counts as a touch, e.g. when an unlock is approved on a phone while nobody touched the tablet.
export function resetIdle() {
  lastTouch = Date.now();
}

function readStored() {
  try {
    return JSON.parse(localStorage.getItem(KIOSK_KEY) ?? 'null');
  } catch {
    return null;
  }
}

function store() {
  try {
    if (kiosk) localStorage.setItem(KIOSK_KEY, JSON.stringify(kiosk));
    else localStorage.removeItem(KIOSK_KEY);
  } catch {
    // Storage can be unavailable (private mode); kiosk mode then lasts for this visit.
  }
}

// Screen wake lock. Chrome grants it on load; Safari only from the first tap after that, so every tap tries again until
// it holds. It is lost whenever the page is hidden, and the browser may refuse it (power saving), so it is best effort.
async function keepScreenOn() {
  if (!kiosk || isLetSleep() || wakeLock || requestingWakeLock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
  requestingWakeLock = true;
  try {
    const sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => {
      if (wakeLock === sentinel) wakeLock = null;
    });
    if (kiosk && !isLetSleep()) wakeLock = sentinel;
    else sentinel.release();
  } catch {
    // Not now (no tap yet, power saving); the next tap tries again.
  } finally {
    requestingWakeLock = false;
  }
}

// For Settings: whether the screen is really being kept on, and if not, why.
export function screenState() {
  if (!window.isSecureContext) return 'insecure';
  if (!('wakeLock' in navigator)) return 'unsupported';
  return wakeLock ? 'on' : 'off';
}

function setMaySleep(value) {
  maySleep = value;
  settleSleep();
}

function settleSleep() {
  if (isLetSleep()) {
    wakeLock?.release();
    wakeLock = null;
  }
  restCameras(isLetSleep());
}

export function isLetSleep() {
  return maySleep && !isKeptOn();
}

// By the "Keep screen on" flow card.
export function isKeptOn() {
  return keptUntil > Date.now();
}

// For how much longer, in ms.
export function keptOnFor() {
  return Math.max(0, keptUntil - Date.now());
}

// A playing camera keeps an iPad on by itself, so while the screen may sleep they pause (camera-live.js).
function restCameras(value) {
  clearTimeout(restTimer);
  if (camerasRest === value) return;
  camerasRest = value;
  document.dispatchEvent(new CustomEvent('cameras-rest', { detail: value }));
}

export function doCamerasRest() {
  return camerasRest;
}

// The "Let screen sleep" flow card.
export function letScreenSleep() {
  cardRanAt = performance.now();
  keptUntil = 0;
  setMaySleep(true);
}

// The "Keep screen on" flow card, as the app announces it.
export function keepScreenOnByFlow(ms) {
  cardRanAt = performance.now();
  keepOnFor(ms);
}

// The app's answer to a report sent at askedAt (performance.now()). One that a card overtook may be out of date.
export function answeredKeptOn(ms, askedAt) {
  if (ms != null && askedAt > cardRanAt) keepOnFor(ms);
}

// For this many ms, or 0 when no flow does (any more). While one does, each answer asks for the wake lock again if it
// isn't held.
function keepOnFor(ms) {
  const before = keptUntil;
  keptUntil = ms > 0 ? Date.now() + ms : 0;
  // Nothing changed: cameras playing for a moment after a wake go on.
  if ((before > 0) !== (keptUntil > 0)) settleSleep();
  if (keptUntil > 0) keepScreenOn();
}

// A new highlight is there to be seen, also after a push woke the screen.
export function keepOnForHighlight() {
  highlightedAt = Date.now();
  setMaySleep(false);
  keepScreenOn();
}

// How long until the screen may sleep; null when it is kept on until something else happens.
export function sleepsIn() {
  if (!kiosk || isKeptOn() || !(state.sleepMinutes > 0) || isHighlighted()) return null;
  return Math.max(0, lastRealTouch + state.sleepMinutes * 60_000 - Date.now());
}

function checkSleep() {
  if (keptUntil > 0 && !isKeptOn()) keepOnFor(0);
  // A highlight just announced may still be on its way to the screen.
  if (!maySleep && Date.now() - highlightedAt > SLEEP_CHECK && sleepsIn() === 0) setMaySleep(true);
}

function apply() {
  document.documentElement.classList.toggle('kiosk', kiosk != null);
  if (kiosk) {
    keepScreenOn();
  } else {
    wakeLock?.release();
    wakeLock = null;
  }
}

export function isKiosk() {
  return kiosk != null;
}

export function kioskHome() {
  return kiosk?.home ?? null;
}

export function setKiosk(on, home) {
  kiosk = on ? { home } : null;
  store();
  apply();
}

// After the first load. An address that names a dashboard decides the home dashboard; otherwise the stored one
// does, as long as it still exists.
export function settleKioskHome() {
  if (!kiosk) return;
  if (kiosk.home == null || params.has('dashboard') || state.dashboards[kiosk.home] == null) {
    kiosk.home = state.dashboardId;
    if (!params.has('kiosk')) store();
  }
}

// onHold: the dashboard name was held. onIdle: nobody touched the tablet for two minutes. onTouch: every touch, also
// outside kiosk mode. isHighlightOpen: says whether a highlight is showing.
export function initKiosk({ onHold, onIdle, onTouch, isHighlightOpen }) {
  isHighlighted = isHighlightOpen;
  const touched = () => {
    lastTouch = Date.now();
    lastRealTouch = lastTouch;
    setMaySleep(false);
    onTouch();
  };
  kiosk = readStored() ?? (params.has('kiosk') ? { home: null } : null);
  apply();

  for (const type of ['pointerdown', 'keydown', 'wheel']) {
    addEventListener(type, touched, { capture: true, passive: true });
  }
  // The events during which Safari lets a page keep the screen on.
  for (const type of ['click', 'touchend', 'keydown']) {
    addEventListener(type, keepScreenOn, { capture: true, passive: true });
  }
  // Taps inside an app widget's frame never reach this page. The first one moves the focus into the frame, which does
  // (later taps in the same frame stay invisible).
  addEventListener('blur', () => {
    if (document.activeElement?.tagName !== 'IFRAME') return;
    touched();
    keepScreenOn();
  });
  // Woken without a touch (a push), a screen left alone for long enough may sleep again.
  document.addEventListener('visibilitychange', () => {
    checkSleep();
    keepScreenOn();
    if (!isLetSleep() || document.visibilityState !== 'visible') return;
    // It was probably woken for something to be seen: the cameras play for a moment first.
    restCameras(false);
    restTimer = setTimeout(() => restCameras(true), LIVE_AFTER_WAKE);
  });
  setInterval(checkSleep, SLEEP_CHECK);
  // A long press would otherwise open the context menu on Android.
  addEventListener('contextmenu', (event) => {
    if (kiosk) event.preventDefault();
  });

  let holdTimer = null;
  const title = $('dashboard-name');
  title.addEventListener('pointerdown', () => {
    if (kiosk) holdTimer = setTimeout(onHold, HOLD_FOR_SETTINGS);
  });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) {
    title.addEventListener(type, () => clearTimeout(holdTimer));
  }

  setInterval(() => {
    if (!kiosk || Date.now() - lastTouch < IDLE_RESET) return;
    lastTouch = Date.now();
    onIdle();
  }, 10000);
}
