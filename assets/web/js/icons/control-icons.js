// Device control icons, used as CSS masks (only their shape matters).
//
// LICENSING: these are our own drawings standing in for the Homey web app's control icons, which are Athom
// artwork bundled in the web app (served by Homey at /web) and not licensed for redistribution in an app.
// Each entry names the web app icon it replaces. Swap in Athom's artwork if it becomes available under a
// usable licence, for example through https://github.com/athombv/homey-vectors-public (GPL-3.0).
// Search for "LICENSING:" to find every stand-in.

const svg = (body, strokeWidth = 1.8) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`,
)}`;

const SUN_RAYS = '<path d="M12 2v2.2M12 19.8V22M2 12h2.2M19.8 12H22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>';

const WATER_DROP = '<path d="M12 3.500c3 3.5 5.5 7.3 5.5 10.800a5.5 5.5 0 0 1-11 0C6.5 10.8 9 7 12 3.500z"/><path d="M9.3 14.300c0-1.8.7-3.7 1.7-5.3"/>';
const RAIN_DROPS = '<path d="M8 9c2.2 2.6 3.8 4.8 3.8 7.200a3.8 3.8 0 0 1-7.6 0C4.2 13.8 5.8 11.6 8 9z"/><path d="M15.5 3c1.5 1.8 2.5 3.2 2.5 4.700a2.5 2.5 0 0 1-5 0c0-1.5 1-2.9 2.5-4.700z"/><path d="M18 12.500c1.3 1.6 2.2 2.9 2.2 4.300a2.2 2.2 0 0 1-4.4 0c0-1.4.9-2.7 2.2-4.300z"/>';
const ALARM_BADGE = '<path d="M17.5 14 22 21.500h-9z" fill="#000" stroke="none"/>';

export const CONTROL_ICONS = {
  tabs: {
    // LICENSING: stand-in for the web app's "capabilityTab.button" tab icon (a push button).
    button: svg('<ellipse cx="12" cy="7.3" rx="7.4" ry="3.3" fill="#000" stroke="none"/><path d="M4.6 9.8c1.2 1.7 4 2.6 7.4 2.6s6.2-.9 7.4-2.6v2.8c0 1.9-3.3 3.3-7.4 3.3s-7.4-1.4-7.4-3.3z" fill="#000" stroke="none"/><path d="M3 13.5c-.6.5-.9 1.1-.9 1.7 0 2.4 4.4 4.3 9.9 4.3s9.9-1.9 9.9-4.3c0-.6-.3-1.2-.9-1.7" stroke-width="1.5"/>'),
    // LICENSING: stand-in for the web app's "capabilityTab.sensor" tab icon (a gauge).
    sensor: svg('<path d="M6 19.800a9.8 9.8 0 1 1 12 0"/><path d="m12 12.5-3.6-3.6"/><circle cx="12" cy="12.5" r="1.7" fill="#000"/><path d="M12 5v.01M17.3 7.200v.01M19.3 12.500v.01M4.7 12.500v.01"/>', 1.6),
    // LICENSING: stand-in for the web app's "capabilityTab.onOff" tab icon.
    toggle: svg('<rect x="2.5" y="7" width="19" height="10" rx="5"/><circle cx="7.5" cy="12" r="2.6" fill="#000"/>'),
    // LICENSING: stand-in for the web app's "capabilityTab.slider" tab icon.
    slider: svg('<path d="M3 12h4.6M14.4 12H21"/><circle cx="11" cy="12" r="3.2"/>'),
    // LICENSING: stand-in for the web app's "capabilityTab.color" tab icon.
    color: svg('<circle cx="12" cy="5.5" r="2.3"/><circle cx="18.2" cy="10" r="2.3"/><circle cx="15.8" cy="17.4" r="2.3"/><circle cx="8.2" cy="17.4" r="2.3"/><circle cx="5.8" cy="10" r="2.3"/><circle cx="12" cy="12.4" r="1.5" fill="#000"/>'),
    // LICENSING: stand-in for the web app's "capabilityTab.ternary" tab icon.
    ternary: svg('<path d="m9 6.5 3-3 3 3M9 17.5l3 3 3-3"/><circle cx="12" cy="12" r="2.2"/>'),
    // LICENSING: stand-in for the web app's "capabilityTab.thermostat" tab icon (a thermometer).
    thermostat: svg('<path d="M10 14.2V4.5a2 2 0 0 1 4 0v9.7a4 4 0 1 1-4 0z"/><circle cx="12" cy="17.3" r="1.6" fill="#000"/><path d="M12 15.7V9"/>'),
  },
  // Alarms in the sensor list, quiet and active (the others use the Sensors widget's icons).
  alarms: {
    // LICENSING: stand-ins for the web app's two "alarm_generic" icons.
    alarm_generic: {
      default: svg('<circle cx="12" cy="12" r="8.2"/><path d="m8.7 12.5 2.3 2.5 4.2-6.2"/>', 1.6),
      active: svg('<circle cx="12" cy="12" r="8.2"/><path d="M12 7.800v5M12 16v.01" stroke-width="2"/>', 1.6),
    },
    // LICENSING: stand-ins for the web app's two "alarm_water" icons.
    alarm_water: {
      default: svg(WATER_DROP, 1.6),
      active: svg(`${WATER_DROP}${ALARM_BADGE}`, 1.6),
    },
    // LICENSING: stand-ins for the web app's two "alarm_rain" icons.
    alarm_rain: {
      default: svg(RAIN_DROPS, 1.6),
      active: svg(`${RAIN_DROPS}${ALARM_BADGE}`, 1.6),
    },
  },
  lock: {
    // LICENSING: stand-ins for the app's open and closed padlocks on the lock control.
    open: svg('<path d="M8 10.5V7.5a4 4 0 0 1 7.7-1.5" stroke-width="2.4"/><path fill="#000" stroke="none" fill-rule="evenodd" d="M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5V12a1.5 1.5 0 0 1 1.5-1.5zm5.5 3a1.6 1.6 0 0 0-.8 3v2h1.6v-2a1.6 1.6 0 0 0-.8-3z"/>'),
    closed: svg('<path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke-width="2.4"/><path fill="#000" stroke="none" fill-rule="evenodd" d="M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5V12a1.5 1.5 0 0 1 1.5-1.5zm5.5 3a1.6 1.6 0 0 0-.8 3v2h1.6v-2a1.6 1.6 0 0 0-.8-3z"/>'),
  },
  // LICENSING: stand-in for the web app's "capability.onoff" icon on the large power button.
  power: svg('<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>', 2.4),
  ternary: {
    // LICENSING: stand-ins for the web app's up / stop / down icons of the ternary (window coverings) control.
    up: svg('<path d="m6 15 6-6 6 6"/>', 2.4),
    idle: svg('<circle cx="12" cy="12" r="5"/>', 2.4),
    down: svg('<path d="m6 9 6 6 6-6"/>', 2.4),
  },
  slider: {
    // LICENSING: stand-ins for the web app's slider end icons for lights (full and dimmed sun).
    lightUpper: svg(`<circle cx="12" cy="12" r="4.4" fill="#000"/>${SUN_RAYS}`),
    lightLower: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3.5v1M12 19.5v1M3.5 12h1M19.5 12h1M6 6l.7.7M17.3 17.3l.7.7M6 18l.7-.7M17.3 6.7l.7-.7"/>'),
    // LICENSING: stand-ins for the web app's slider end icons for window coverings (open and closed blind).
    blindUpper: svg('<rect x="4" y="4" width="16" height="16" rx="1.5"/><rect x="4" y="4" width="16" height="4" rx="1.5" fill="#000"/>'),
    blindLower: svg('<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 8h16M4 12h16M4 16h16"/>'),
    // LICENSING: stand-ins for the web app's generic slider end icons.
    defaultUpper: svg('<path d="M12 6v12M6 12h12"/>', 2.4),
    defaultLower: svg('<path d="M6 12h12"/>', 2.4),
  },
};
