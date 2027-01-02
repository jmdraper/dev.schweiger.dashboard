// Live camera (device_camera_live). Homey Pro converts the camera's stream (RTSP, HLS, …) to WebRTC with go2rtc, or the
// camera's app hands the offer on to a camera that speaks WebRTC itself (Google Nest), so the browser plays it
// directly: it sends a WebRTC offer to the Homey and keeps the stream alive. The stream stops while the page is hidden
// and starts again when it is shown.
// The offer is the Homey app's: audio, video, then a data channel unless the camera's app said it can't take one. Nest
// refuses any other order ("Offer must contain each of audio, video and application m lines in that order"); go2rtc
// ignores the data channel.
// Every widget showing the same camera video shares one stream. A new stream only starts at the camera's next keyframe,
// which can take seconds (the camera ignores the browser's requests for one), so a second widget for a camera that is
// already live (a highlight's copy, when this screen's dashboard has the camera too) plays at once instead of standing
// still on the snapshot.

import { findDevice } from '../devices.js';
import { el, note } from '../dom.js';
import { COLLAPSE_ICON, EXPAND_ICON } from '../icons.js';
import { doCamerasRest } from '../kiosk.js';
import { state } from '../state.js';

const KEEP_ALIVE = 30_000; // Homey drops a stream after two minutes without one.
const RETRIES = [1500, 4000, 10_000]; // The wait before each new attempt; the last one repeats.
const STEADY = 30_000; // A stream that ran this long starts over with the shortest wait.
const GRACE = 8000; // How long a disconnected stream may take to recover by itself, as it nearly always does.
const NOTICE = 1500; // How long before that is worth mentioning.
const WEAK = 'Weak signal…';
const OVERLAY_SHOWN = 4000; // How long the name and buttons stay over a live picture.

// iPads and iPhones put their own player controls over full screen and keep the taps, so there the picture fills the page
// instead (as a popover, above everything else).
const FILLS_PAGE = navigator.maxTouchPoints > 0 && 'GestureEvent' in window && 'showPopover' in HTMLElement.prototype;

const SWIPE = 60; // How far a finger moves sideways to switch cameras,
const SLIDE = 220; // and how long the next one takes to slide in.

// The drawn cameras: frame → { videoId, start }.
const cameras = new Map();
let sliding = false;
let swipedAt = 0;

// A highlight shows a camera full screen too, without it being a full-screen popover itself.
const isHighlighted = (frame) => frame.closest('.highlight.is-fullscreen') != null;

// Full screen, a swipe shows the dashboard's next (1) or previous (-1) camera, round and round.
async function switchCamera(frame, step) {
  const byVideo = new Map();
  for (const candidate of document.querySelectorAll('.camera-live')) {
    const videoId = cameras.get(candidate)?.videoId;
    if (videoId == null) continue;
    // Of two widgets with the same camera, the one on screen counts.
    if (!byVideo.has(videoId) || candidate === frame || isHighlighted(candidate)) byVideo.set(videoId, candidate);
  }
  const order = [...byVideo.values()];
  if (sliding || order.length < 2) return;
  const next = order[(order.indexOf(frame) + step + order.length) % order.length];
  sliding = true;
  const slide = (target, from, to) => target.animate({ translate: [from, to] }, { duration: SLIDE, easing: 'ease-out' }).finished.catch(() => {});
  if (isHighlighted(next)) {
    // It is still there, underneath.
    await slide(frame, '0', `${step * -100}%`);
  } else {
    cameras.get(next).start();
    // Closes with the highlight (highlight.js).
    next.classList.toggle('is-over-highlight', isHighlighted(frame) || frame.classList.contains('is-over-highlight'));
    next.showPopover();
    await slide(next, `${step * 100}%`, '0');
  }
  if (frame.matches(':popover-open')) frame.hidePopover();
  sliding = false;
}

// video id → shared stream, while any widget shows it.
const streams = new Map();

function iceGathered(pc, timeout) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    };
    const check = () => pc.iceGatheringState === 'complete' && done();
    pc.addEventListener('icegatheringstatechange', check);
    setTimeout(done, timeout);
  });
}

// Whether the offer gets a data channel: yes, unless the camera's app created the video with dataChannel: false.
async function wantsDataChannel(videoId) {
  const videos = await state.client.api('GET', '/api/manager/videos/video').catch(() => null);
  const video = Object.values(videos ?? {}).find((candidate) => candidate.id === videoId);
  return video?.options?.dataChannel !== false;
}

// The stream of one camera video: { stream, status } for its widgets, where status is '' once frames arrive, else
// what to show instead of "Live". subscribe(fn) calls fn with it on every change and returns an unsubscribe; the stream
// runs while anyone is subscribed.
function liveStream(videoId) {
  if (streams.has(videoId)) return streams.get(videoId);
  const listeners = new Set();
  const shared = { stream: null, status: 'Connecting…' };
  let pc = null;
  let keepAlive = null;
  let retry = null;
  let grace = null;
  let notice = null;
  let attempts = 0;
  let startedAt = 0;
  const dataChannel = wantsDataChannel(videoId);
  const api = (path, payload) => state.client.api('POST', `/api/manager/videos/video/${videoId}${path}`, payload);
  const emit = () => listeners.forEach((listener) => listener(shared));
  const showStatus = (text) => {
    shared.status = text;
    emit();
  };

  function stop() {
    clearInterval(keepAlive);
    for (const timer of [retry, grace, notice]) clearTimeout(timer);
    // The widgets keep their last frame, so they are told before the picture goes.
    shared.stream = null;
    emit();
    pc?.close();
    pc = null;
  }

  function retryLater(message) {
    stop();
    showStatus(message);
    if (Date.now() - startedAt > STEADY) attempts = 0;
    const wait = RETRIES[Math.min(attempts, RETRIES.length - 1)];
    attempts += 1;
    if (listeners.size > 0 && document.visibilityState === 'visible') retry = setTimeout(start, wait);
  }

  // "disconnected" is often over within a second and the stream goes on, while a new one waits for a keyframe.
  function rideOut() {
    const before = shared.status;
    notice = setTimeout(() => showStatus(WEAK), NOTICE);
    grace = setTimeout(() => retryLater('Reconnecting…'), GRACE);
    return () => {
      clearTimeout(notice);
      clearTimeout(grace);
      if (shared.status === WEAK) showStatus(before);
    };
  }

  async function start() {
    stop();
    startedAt = Date.now();
    showStatus('Connecting…');
    const connection = new RTCPeerConnection();
    pc = connection;
    connection.addTransceiver('audio', { direction: 'recvonly' });
    connection.addTransceiver('video', { direction: 'recvonly' });
    connection.addEventListener('track', (event) => {
      if (pc !== connection) return;
      const stream = shared.stream ?? event.streams[0] ?? new MediaStream();
      if (!stream.getTracks().includes(event.track)) stream.addTrack(event.track);
      shared.stream = stream;
      // A remote track stays muted until its first packets arrive, which is when there is something to show.
      if (event.track.kind === 'video') {
        const live = () => pc === connection && shared.status !== '' && showStatus('');
        event.track.addEventListener('unmute', live);
        if (!event.track.muted) live();
      }
      emit();
    });
    let recovered = null;
    connection.addEventListener('connectionstatechange', () => {
      if (pc !== connection) return;
      if (connection.connectionState === 'failed') retryLater('Reconnecting…');
      else if (connection.connectionState === 'disconnected') recovered ??= rideOut();
      else if (connection.connectionState === 'connected') {
        recovered?.();
        recovered = null;
      }
    });
    try {
      const withDataChannel = await dataChannel;
      if (pc !== connection) return;
      if (withDataChannel) connection.createDataChannel('data');
      await connection.setLocalDescription(await connection.createOffer());
      await iceGathered(connection, 3000);
      const { answerSdp, streamId } = await api('/offer', { offer: connection.localDescription.sdp });
      if (pc !== connection) return;
      await connection.setRemoteDescription({ type: 'answer', sdp: answerSdp });
      if (streamId) keepAlive = setInterval(() => api('/keep-alive', { streamId }).catch(() => {}), KEEP_ALIVE);
    } catch (error) {
      if (pc === connection) retryLater(`No live video: ${error.message}`);
    }
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') start();
    else stop();
  };

  shared.subscribe = (listener) => {
    listeners.add(listener);
    if (listeners.size === 1) {
      document.addEventListener('visibilitychange', onVisibility);
      start();
    } else {
      listener(shared);
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size > 0) return;
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
      streams.delete(videoId);
    };
  };
  // After an error, a tap on the status tries again.
  shared.retry = () => {
    if (shared.status !== '') start();
  };
  // A widget saw a frame; covers browsers that don't report the track unmuting.
  shared.playing = () => {
    if (pc != null && shared.status === 'Connecting…') showStatus('');
  };
  streams.set(videoId, shared);
  return shared;
}

export function mountCameraLive({ body, widget }) {
  const device = findDevice(body, widget.data?.deviceId);
  if (device == null) return;
  const video = device.videos?.find((candidate) => candidate.id === widget.data?.deviceVideoId) ?? device.videos?.[0];
  const videoId = video?.videoObj?.id;
  if (videoId == null) return note(body, `${device.name} has no live video.`);

  const frame = el('div', 'snapshot camera-live');
  const player = el('video');
  player.muted = true;
  player.playsInline = true;
  // Safari keeps the screen on while a live picture plays, muted or not, so it pauses while the screen may sleep. The
  // stream goes on, so it is live again at once.
  let resting = doCamerasRest();
  player.autoplay = !resting;
  const onRest = ({ detail }) => {
    resting = detail;
    player.autoplay = !resting;
    if (resting) player.pause();
    else if (player.srcObject != null) player.play().catch(() => {});
    if (shared != null) showStatus(shared.status);
  };
  document.addEventListener('cameras-rest', onRest);
  // A fresh snapshot to show until the stream plays. Not when the stream is already live for another widget: its next
  // frame is a moment away, and the large snapshot would load and draw first on a slow device.
  const snapshot = device.images?.find((image) => image.type === 'camera')?.imageObj?.url;
  if (snapshot && streams.get(videoId)?.status !== '') player.poster = `${state.client.base}${snapshot}?v=${Date.now()}`;
  // The last frame, over the player from when a stream ends until the next one plays.
  const still = el('canvas', 'camera-still');
  still.hidden = true;
  let playing = false;
  const keepLastFrame = () => {
    if (!playing || !player.videoWidth) return;
    playing = false;
    still.width = player.videoWidth;
    still.height = player.videoHeight;
    still.getContext('2d').drawImage(player, 0, 0);
    still.hidden = false;
  };
  player.addEventListener('playing', () => {
    playing = true;
    still.hidden = true;
  });
  // Like the app: the name and the stream's title over the picture, a red "Live" once it plays, a full-screen button.
  // A few seconds later only the picture is left; the mouse brings them back, or entering or leaving full screen.
  const overlay = el('div', 'camera-overlay');
  overlay.append(el('div', 'camera-name', `${widget.title ?? device.name} - ${video.title ?? 'Live'}`));
  const status = el('button', 'camera-status');
  status.type = 'button';
  overlay.append(status);
  const fullscreen = el('button', 'camera-fullscreen');
  fullscreen.type = 'button';
  if (FILLS_PAGE) frame.popover = 'manual';
  const isFullscreen = () => (FILLS_PAGE
    ? frame.matches(':popover-open')
    : (document.fullscreenElement ?? document.webkitFullscreenElement) === frame);
  let live = false;
  let hideTimer = null;
  const showOverlay = () => {
    clearTimeout(hideTimer);
    frame.classList.remove('is-bare');
    if (live) hideTimer = setTimeout(() => frame.classList.add('is-bare'), OVERLAY_SHOWN);
  };
  frame.addEventListener('pointermove', (event) => event.pointerType === 'mouse' && showOverlay());
  const onFullscreenChange = () => {
    const filling = isFullscreen() || isHighlighted(frame);
    fullscreen.innerHTML = filling ? COLLAPSE_ICON : EXPAND_ICON;
    fullscreen.setAttribute('aria-label', filling ? 'Exit full screen' : 'Full screen');
    showOverlay();
  };
  onFullscreenChange();
  // A tap on a live picture (or the button, live or not) opens it full screen; there, a tap anywhere returns to the
  // dashboard: a kiosk has no Esc key. The same when a flow put it there (a full-screen highlight), or a swipe from one.
  frame.addEventListener('click', (event) => {
    if (Date.now() - swipedAt < 400) return; // The end of a swipe, not a tap.
    if (isHighlighted(frame) || (isFullscreen() && frame.classList.contains('is-over-highlight'))) {
      document.dispatchEvent(new CustomEvent('close-highlight'));
      return;
    }
    if (!isFullscreen() && !live && !fullscreen.contains(event.target)) return;
    if (FILLS_PAGE) {
      frame.classList.remove('is-over-highlight');
      frame.togglePopover();
    } else if (isFullscreen()) {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else document.webkitExitFullscreen?.();
    } else if (frame.requestFullscreen) frame.requestFullscreen().catch(() => {});
    else if (frame.webkitRequestFullscreen) frame.webkitRequestFullscreen();
    else player.webkitEnterFullscreen?.();
  });
  if (FILLS_PAGE) {
    let start = null;
    frame.addEventListener('pointerdown', (event) => {
      if (event.isPrimary) start = isFullscreen() || isHighlighted(frame) ? event : null;
      else start = null; // Two fingers aren't a swipe.
    });
    frame.addEventListener('pointercancel', () => { start = null; });
    frame.addEventListener('pointerup', (event) => {
      if (start == null) return;
      const across = event.clientX - start.clientX;
      const along = event.clientY - start.clientY;
      start = null;
      if (Math.abs(across) < SWIPE || Math.abs(across) < 2 * Math.abs(along)) return;
      swipedAt = Date.now();
      switchCamera(frame, across < 0 ? 1 : -1);
    });
  }
  // A highlight can close it too.
  if (FILLS_PAGE) frame.addEventListener('toggle', onFullscreenChange);
  document.addEventListener('highlight-changed', onFullscreenChange);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  frame.append(player, still, overlay, fullscreen);
  body.append(frame);

  const showStatus = (streamStatus) => {
    const text = streamStatus || (resting ? 'Paused' : '');
    status.textContent = text || 'Live';
    status.classList.toggle('is-live', !text);
    // Anything but "Live" stays; it says why there is no picture.
    if (live === !text) return;
    live = !text;
    frame.classList.toggle('is-openable', live);
    showOverlay();
  };
  let shared = null;
  let unsubscribe = null;
  const update = ({ stream, status: text }) => {
    if (stream == null) {
      keepLastFrame();
    } else if (player.srcObject !== stream) {
      player.srcObject = stream;
      if (!resting) player.play().catch(() => {});
    }
    showStatus(text);
  };
  player.addEventListener('loadeddata', () => shared?.playing());
  const play = () => {
    if (unsubscribe) return shared.retry();
    shared = liveStream(videoId);
    unsubscribe = shared.subscribe(update);
  };

  status.addEventListener('click', (event) => {
    if (live || isFullscreen()) return;
    // Only starts the stream: another widget may already have it live, and the tap would open it full screen.
    event.stopPropagation();
    play();
  });
  cameras.set(frame, { videoId, start: () => unsubscribe ?? play() });
  if (widget.data?.autoplay === false) {
    showStatus('Play live video');
  } else {
    play();
  }
  return () => {
    cameras.delete(frame);
    clearTimeout(hideTimer);
    document.removeEventListener('cameras-rest', onRest);
    document.removeEventListener('highlight-changed', onFullscreenChange);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    unsubscribe?.();
    player.srcObject = null;
  };
}
