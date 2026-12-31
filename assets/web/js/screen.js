// Screens: each browser keeps a random id of its own, so the app can name it ("Hallway tablet") and flow cards can aim
// at it. The id survives reloads and Settings → Forget. The name is given when the browser is approved and changed in
// the app's settings in the Homey app. A browser without storage (private mode) has no id and only follows flow cards
// aimed at all screens. It also reports whether it is on, for the flow cards about that, and learns from the answer
// whether a flow keeps it on. Only when served by the app.

import { APP_ID, servedByHomey } from './config.js';
import { answeredKeptOn } from './kiosk.js';
import { subscribe } from './realtime.js';
import { STORAGE_KEY, state } from './state.js';

const SCREEN_KEY = `${STORAGE_KEY}:screen`;

// While visible, a beat this often; a report that didn't get through is tried again sooner (on waking, Wi-Fi takes a
// moment). Touches are reported at most once a minute.
const BEAT = 30_000;
const RETRY = 3000;
const TOUCH_EVERY = 60_000;

let id; // Read once; null without storage.

// crypto.randomUUID() needs https, and the dashboard may be opened over plain http.
function newId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function screenId() {
  if (id !== undefined) return id;
  try {
    id = localStorage.getItem(SCREEN_KEY);
    if (id == null) {
      const created = newId();
      localStorage.setItem(SCREEN_KEY, created);
      // An id that wasn't stored would be a new screen on every load.
      id = localStorage.getItem(SCREEN_KEY) === created ? created : null;
    }
  } catch {
    id = null;
  }
  return id;
}

// A name you can recognise in the settings page, e.g. "Safari on iPad".
export function browserName() {
  const ua = navigator.userAgent;
  const browser = /Edg/.test(ua) ? 'Edge'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox'
      : /Chrome|CriOS/.test(ua) ? 'Chrome'
        : /Safari/.test(ua) ? 'Safari'
          : 'Browser';
  // iPads ask for the desktop site, so they look like a Mac with a touch screen.
  const device = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
    : /iPhone/.test(ua) ? 'iPhone'
      : /Android/.test(ua) ? 'Android'
        : /Macintosh/.test(ua) ? 'Mac'
          : /Windows/.test(ua) ? 'Windows'
            : /Linux/.test(ua) ? 'Linux'
              : null;
  return device ? `${browser} on ${device}` : browser;
}

// Tells the app this screen is here (it adds one it doesn't know yet) and learns its name. On load and after
// reconnecting.
export async function registerScreen() {
  if (!servedByHomey || screenId() == null) return;
  const askedAt = performance.now();
  try {
    const { name, sleepMinutes, keptOnFor } = await state.client.api('POST', `/api/app/${APP_ID}/screen-hello`, {
      token: state.client.token, id: screenId(), name: browserName(),
    });
    state.screenName = name;
    state.sleepMinutes = sleepMinutes;
    answeredKeptOn(keptOnFor, askedAt);
  } catch (error) {
    console.info(`Screen: ${error.message}`);
  }
}

// keepalive: a report sent while the page is being hidden still gets out.
async function report(event) {
  const askedAt = performance.now();
  const answer = await state.client.api('POST', `/api/app/${APP_ID}/screen-state`, {
    token: state.client.token, id: screenId(), event, at: Date.now(),
  }, { keepalive: true, signal: AbortSignal.timeout(10_000) });
  answeredKeptOn(answer?.keptOnFor, askedAt);
}

let watching = false;
let saidVisible = false;
let nextReport = null;
let touchSaidAt = 0;

async function reportVisible() {
  clearTimeout(nextReport);
  if (document.visibilityState !== 'visible') return;
  const arrived = await report(saidVisible ? 'beat' : 'visible').then(() => true, () => false);
  if (document.visibilityState !== 'visible') return;
  saidVisible ||= arrived;
  clearTimeout(nextReport);
  nextReport = setTimeout(reportVisible, arrived ? BEAT : RETRY);
}

function watchVisibility() {
  watching = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') return reportVisible();
    clearTimeout(nextReport);
    saidVisible = false;
    report('hidden').catch(() => {});
  });
  reportVisible();
}

export function reportTouch() {
  if (!watching || Date.now() - touchSaidAt < TOUCH_EVERY) return;
  touchSaidAt = Date.now();
  report('touch').catch(() => {});
}

// Needs the client and the realtime connection. Keeps the name current when it is changed in the Homey app.
export function watchScreen() {
  if (!servedByHomey || screenId() == null) return;
  subscribe(`homey:app:${APP_ID}`, 'screens', (screens) => {
    // Forgotten while open, it has no name until the next load adds it back under its browser name.
    const self = Array.isArray(screens) ? screens.find((screen) => screen.id === screenId()) : null;
    state.screenName = self?.name ?? null;
    state.sleepMinutes = self?.sleepMinutes ?? 0;
  });
  // The app ignores reports of a screen it doesn't know.
  registerScreen().then(watchVisibility);
}
