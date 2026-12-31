// Shared runtime state: config, Homey client and loaded data.

export const STORAGE_KEY = 'homey-web-dashboard';

export const params = new URLSearchParams(location.search);

export const state = {
  config: null,
  client: null,
  realtime: null,
  dashboards: {},
  dashboardId: null,
  system: {},
  me: null,
  data: {},
  dataErrors: {},
  locales: new Map(),
  screenName: null, // What the app calls this browser (screen.js).
  sleepMinutes: 0, // Without a touch for this long, a kiosk tablet may sleep (0: never); set in the app's settings.
  highlighted: null, // The widget a flow highlighted (highlight.js), shown over the dashboard.
};
