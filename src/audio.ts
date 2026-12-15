import type { SfxName } from './types';

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(value: boolean): void {
  muted = value;
}

export function unlockAudio(): void {
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, slide?: number): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur);
  amp.gain.setValueAtTime(gain, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(dur: number, gain: number): void {
  if (!ctx) return;
  const count = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, count, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < count; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / count);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const amp = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  amp.gain.setValueAtTime(gain, ctx.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  src.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);
  src.start();
}

function arp(notes: number[], step: number, type: OscillatorType, gain: number): void {
  notes.forEach((freq, i) => {
    window.setTimeout(() => tone(freq, step, type, gain), i * step * 1000);
  });
}

export function playSfx(name: SfxName): void {
  if (muted || !ctx) return;
  switch (name) {
    case 'ui':
      tone(740, 0.05, 'square', 0.05);
      break;
    case 'deny':
      tone(110, 0.12, 'square', 0.06, 70);
      break;
    case 'move':
      tone(240, 0.06, 'square', 0.04, 360);
      break;
    case 'laser':
      tone(1400, 0.09, 'square', 0.05, 280);
      break;
    case 'burst':
      tone(900, 0.05, 'square', 0.05, 400);
      window.setTimeout(() => tone(860, 0.05, 'square', 0.05, 380), 45);
      window.setTimeout(() => tone(820, 0.05, 'square', 0.05, 340), 90);
      break;
    case 'rocket':
      tone(180, 0.16, 'sawtooth', 0.06, 60);
      break;
    case 'boom':
      noise(0.28, 0.12);
      tone(70, 0.22, 'square', 0.07, 40);
      break;
    case 'door':
      tone(360, 0.06, 'square', 0.05);
      window.setTimeout(() => tone(520, 0.07, 'square', 0.05), 60);
      break;
    case 'pickup':
      tone(620, 0.05, 'square', 0.05, 880);
      break;
    case 'heal':
      arp([523, 659, 784], 0.07, 'square', 0.04);
      break;
    case 'death':
      tone(420, 0.22, 'square', 0.06, 70);
      break;
    case 'turn':
      arp([392, 523, 659], 0.06, 'square', 0.045);
      break;
    case 'fanfare':
      arp([523, 659, 784, 1046], 0.09, 'square', 0.05);
      break;
    case 'collapse':
      noise(0.16, 0.08);
      tone(90, 0.14, 'square', 0.05, 40);
      break;
    default:
      break;
  }
}
