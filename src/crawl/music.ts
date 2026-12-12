// THE 12 PUBS: the arrival blast. When the host taps WE'VE ARRIVED, every phone plays about 20 seconds of music at
// the page's full volume (the phone's own volume buttons still decide how loud that is). It plays the file at
// /audio/pubs-theme.mp3 if the site has one, and a built-in Jingle Bells (public domain, made with WebAudio) if not.
// Browsers only allow sound after a tap, so the first tap on any 12 Pubs screen unlocks it.
import { useEffect, useRef } from 'react';
import type { Crawl } from '../lib/crawl';

const FILE = '/audio/pubs-theme.mp3';
const MAX_MS = 20000;

let ctx: AudioContext | null = null;
let file: HTMLAudioElement | null = null;      // the host's own track, once we know the site has it
let checked = false;
let stopTimer: ReturnType<typeof setTimeout> | undefined;
let live: AudioNode[] = [];

function context(): AudioContext | null {
  try {
    if (!ctx) { const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; ctx = new AC(); }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

/** Call from a tap: wakes the audio context and, if the site has a theme file, primes it so it can start later by itself. */
export function unlockMusic() {
  context();
  if (!checked) {
    checked = true;
    fetch(FILE, { method: 'HEAD' }).then(r => {
      if (!r.ok || !/^audio\//.test(r.headers.get('content-type') ?? '')) return;
      const a = new Audio(FILE);
      a.preload = 'auto'; a.volume = 1;
      file = a;
    }).catch(() => undefined);
  } else if (file && file.paused && !file.dataset.primed) {
    const a = file;
    a.dataset.primed = '1';
    a.muted = true;
    a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; delete a.dataset.primed; });
  }
}

export function stopMusic() {
  clearTimeout(stopTimer);
  if (file) { try { file.pause(); file.currentTime = 0; } catch { /* ignore */ } }
  for (const n of live) { try { (n as OscillatorNode).stop?.(); n.disconnect(); } catch { /* ignore */ } }
  live = [];
}

// Jingle Bells, the chorus twice: [note, beats]
const N: Record<string, number> = { C: 523.25, D: 587.33, E: 659.25, F: 698.46, G: 783.99 };
const TUNE: [string, number][] = [
  ['E', 1], ['E', 1], ['E', 2], ['E', 1], ['E', 1], ['E', 2], ['E', 1], ['G', 1], ['C', 1.5], ['D', 0.5], ['E', 4],
  ['F', 1], ['F', 1], ['F', 1.5], ['F', 0.5], ['F', 1], ['E', 1], ['E', 1], ['E', 0.5], ['E', 0.5], ['E', 1], ['D', 1], ['D', 1], ['E', 1], ['D', 2], ['G', 2],
  ['E', 1], ['E', 1], ['E', 2], ['E', 1], ['E', 1], ['E', 2], ['E', 1], ['G', 1], ['C', 1.5], ['D', 0.5], ['E', 4],
  ['F', 1], ['F', 1], ['F', 1.5], ['F', 0.5], ['F', 1], ['E', 1], ['E', 1], ['E', 0.5], ['E', 0.5], ['G', 1], ['G', 1], ['F', 1], ['D', 1], ['C', 4],
];

function jingle() {
  const ac = context();
  if (!ac) return;
  const beat = 0.25;
  const out = ac.createDynamicsCompressor();          // keeps it loud without clipping
  const master = ac.createGain(); master.gain.value = 0.9;
  out.connect(master); master.connect(ac.destination);
  live.push(out, master);
  let t = ac.currentTime + 0.08;
  for (const [note, beats] of TUNE) {
    const dur = beats * beat;
    for (const [type, mult, vol] of [['square', 1, 0.5], ['triangle', 0.5, 0.6], ['sawtooth', 2, 0.12]] as const) {
      const o = ac.createOscillator(); const g = ac.createGain();
      o.type = type; o.frequency.value = N[note] * mult;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.1, dur * 0.92));
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur);
      live.push(o, g);
    }
    t += dur;
  }
}

/** Play the arrival music now. A second call restarts it. */
export function blast() {
  stopMusic();
  if (file) {
    const a = file;
    a.volume = 1; a.muted = false;
    a.play().then(() => { stopTimer = setTimeout(stopMusic, MAX_MS); }).catch(() => jingle());
  } else jingle();
}

/** Unlock sound on the first tap, and blast when the crawl arrives at a pub (travel → open). */
export function useArrivalMusic(c: Crawl | null) {
  useEffect(() => {
    const tap = () => unlockMusic();
    const evs = ['pointerup', 'touchend', 'click'] as const;      // the events a browser counts as a real tap
    evs.forEach(e => document.addEventListener(e, tap));
    return () => evs.forEach(e => document.removeEventListener(e, tap));
  }, []);
  const key = c ? `${c.at}:${c.phase}` : '';
  const prev = useRef(key);
  useEffect(() => {
    if (prev.current && prev.current !== key && c?.phase === 'open') blast();
    prev.current = key;
  }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
}
