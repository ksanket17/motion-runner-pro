/**
 * Adaptive soundtrack — a small synthwave sequencer written in Web Audio.
 * Layers enter as intensity rises:
 *   0 pads + soft arp (menus) · 1 kick + bass · 2 hats + clap · 3 lead arp · 4 power-up drive
 * A low-pass "muffle" sweeps in on stumbles, pauses and game over.
 */

export type MusicState = { intensity: number; tempo: number; muffle: boolean; on: boolean; mood?: "runner" | "kids" };

// A minor: Am – F – C – G (i – VI – III – VII), one chord per bar
const CHORDS = [
  [57, 60, 64],
  [53, 57, 60],
  [48, 52, 55],
  [55, 59, 62],
];
const ROOTS = [33, 29, 36, 31];
// lead motif per bar (semitone offsets from chord root, -1 = rest), 16 steps
const LEAD = [
  [12, -1, 15, -1, 19, -1, 15, 12, -1, 10, -1, 12, 15, -1, 12, -1],
  [12, -1, 16, -1, 19, -1, 16, -1, 12, -1, 19, -1, 16, 15, -1, -1],
  [12, -1, 16, 19, -1, 16, -1, 12, 14, -1, 16, -1, 19, -1, 21, -1],
  [12, -1, 16, -1, 19, 21, -1, 19, -1, 16, -1, 14, 12, -1, -1, -1],
];

// Kids mood: bright C major — C – G – Am – F
const K_CHORDS = [
  [60, 64, 67],
  [59, 62, 67],
  [57, 60, 64],
  [57, 60, 65],
];
const K_ROOTS = [36, 31, 33, 29];
const K_LEAD = [
  [16, -1, 19, -1, 24, -1, 19, -1, 16, -1, 14, -1, 12, -1, -1, -1],
  [14, -1, 19, -1, 23, -1, 19, -1, 14, -1, 16, -1, 19, -1, -1, -1],
  [12, -1, 16, -1, 19, -1, 24, -1, 21, -1, 19, -1, 16, -1, -1, -1],
  [17, -1, 16, -1, 14, -1, 12, -1, 14, -1, 16, -1, 19, -1, -1, -1],
];

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

export class Music {
  private out: GainNode;
  private filter: BiquadFilterNode;
  private comp: DynamicsCompressorNode;
  private delay: DelayNode;
  private delayFb: GainNode;
  private delaySend: GainNode;
  private verbSend: GainNode;
  private noise: AudioBuffer;
  private next = 0;
  private step = 0;
  private bar = 0;
  private level = 0;
  private padVoices: { osc: OscillatorNode[]; gain: GainNode } | null = null;
  private mood: "runner" | "kids" = "runner";
  private get chords() {
    return this.mood === "kids" ? K_CHORDS : CHORDS;
  }
  private get roots() {
    return this.mood === "kids" ? K_ROOTS : ROOTS;
  }
  private get lead() {
    return this.mood === "kids" ? K_LEAD : LEAD;
  }

  constructor(
    private ctx: AudioContext,
    dest: AudioNode,
  ) {
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.18;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 18000;
    this.filter.Q.value = 0.8;
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    this.out.connect(this.filter);
    this.filter.connect(this.comp);
    this.comp.connect(dest);

    // ping-pong-ish delay for arps/lead
    this.delay = ctx.createDelay(1);
    this.delayFb = ctx.createGain();
    this.delayFb.gain.value = 0.32;
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 0.28;
    const dlp = ctx.createBiquadFilter();
    dlp.type = "lowpass";
    dlp.frequency.value = 3200;
    this.delaySend.connect(this.delay);
    this.delay.connect(dlp);
    dlp.connect(this.delayFb);
    this.delayFb.connect(this.delay);
    dlp.connect(this.out);

    // generated-impulse reverb
    const verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    verb.buffer = ir;
    this.verbSend = ctx.createGain();
    this.verbSend.gain.value = 0.22;
    this.verbSend.connect(verb);
    verb.connect(this.out);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i += 1) nd[i] = Math.random() * 2 - 1;
  }

  update(s: MusicState): void {
    const t = this.ctx.currentTime;
    this.level = s.on ? s.intensity : -1;
    this.mood = s.mood ?? "runner";
    this.filter.frequency.setTargetAtTime(s.muffle ? 520 : s.intensity >= 4 ? 18000 : 9000 + s.intensity * 2000, t, s.muffle ? 0.05 : 0.25);
    if (!s.on) {
      this.stopPad(t);
      return;
    }
    const spb = 60 / s.tempo / 4; // 16th notes
    this.delay.delayTime.setTargetAtTime(spb * 3, t, 0.1);
    if (this.next < t - 0.1) this.next = t + 0.05;
    let guard = 0;
    while (this.next < t + 0.15 && guard < 16) {
      this.play(this.next, spb);
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar = (this.bar + 1) % 4;
      this.next += spb;
      guard += 1;
    }
  }

  private play(when: number, spb: number): void {
    const L = this.level;
    const st = this.step;
    const bar = this.bar;
    if (st === 0) this.pad(when, bar, spb * 16);
    // soft arp always (menus included)
    if (st % 2 === 0) {
      const ch = this.chords[bar]!;
      const n = ch[(st / 2) % 3]! + (st >= 8 ? 12 : 0);
      this.pluck(when, mtof(n + 12), L <= 0 ? 0.035 : 0.045, spb * 1.5, this.mood === "kids" ? "sine" : "triangle", true);
    }
    if (L >= 1) {
      if (st % 4 === 0) this.kick(when);
      // offbeat octave bass
      if (st % 2 === 0) {
        const root = this.roots[bar]!;
        this.bass(when, mtof(root + (st % 4 === 2 ? 12 : 0)), spb * 1.8);
      }
    }
    if (L >= 2) {
      if (st % 2 === 1 || L >= 4) this.hat(when, st % 4 === 2 ? 0.05 : 0.03, st % 8 === 6 ? 0.16 : 0.055);
      if (st === 4 || st === 12) this.clap(when);
    }
    if (L >= 3) {
      const m = this.lead[bar]![st]!;
      if (m >= 0) this.pluck(when, mtof(this.roots[bar]! + 24 + m), this.mood === "kids" ? 0.06 : 0.07, spb * 2.2, this.mood === "kids" ? "square" : "sawtooth", true);
    }
    if (L >= 4 && st % 4 === 2) this.pluck(when, mtof(this.roots[bar]! + 48), 0.02, spb, "square", true);
  }

  private pad(when: number, bar: number, dur: number): void {
    const ctx = this.ctx;
    this.stopPad(when);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(this.level <= 0 ? 0.05 : 0.035, when + 0.4);
    g.gain.setTargetAtTime(0.0001, when + dur - 0.2, 0.15);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    g.connect(lp);
    lp.connect(this.out);
    lp.connect(this.verbSend);
    const osc: OscillatorNode[] = [];
    for (const n of this.chords[bar]!) {
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = mtof(n);
        o.detune.value = det;
        o.connect(g);
        o.start(when);
        o.stop(when + dur + 0.4);
        osc.push(o);
      }
    }
    this.padVoices = { osc, gain: g };
  }

  private stopPad(when: number): void {
    if (!this.padVoices) return;
    const { gain } = this.padVoices;
    gain.gain.cancelScheduledValues(when);
    gain.gain.setTargetAtTime(0.0001, when, 0.08);
    this.padVoices = null;
  }

  private kick(when: number): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(150, when);
    o.frequency.exponentialRampToValueAtTime(42, when + 0.12);
    g.gain.setValueAtTime(0.65, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.32);
    o.connect(g);
    g.connect(this.out);
    o.start(when);
    o.stop(when + 0.34);
  }

  private bass(when: number, f: number, dur: number): void {
    const o = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = "sawtooth";
    o.frequency.value = f;
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1400, when);
    lp.frequency.exponentialRampToValueAtTime(260, when + dur);
    lp.Q.value = 4;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.22, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(lp);
    lp.connect(g);
    g.connect(this.out);
    o.start(when);
    o.stop(when + dur + 0.02);
  }

  private hat(when: number, dur: number, gain: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.out);
    src.start(when, Math.random() * 0.5);
    src.stop(when + dur + 0.01);
  }

  private clap(when: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1700;
    bp.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    for (const off of [0, 0.012, 0.024]) {
      g.gain.setValueAtTime(0.28, when + off);
      g.gain.exponentialRampToValueAtTime(0.03, when + off + 0.011);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.2);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.out);
    g.connect(this.verbSend);
    src.start(when, Math.random() * 0.5);
    src.stop(when + 0.22);
  }

  private pluck(when: number, f: number, gain: number, dur: number, type: OscillatorType, fx: boolean): void {
    const o = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(type === "sawtooth" ? 3600 : 5000, when);
    lp.frequency.exponentialRampToValueAtTime(700, when + dur);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(lp);
    lp.connect(g);
    g.connect(this.out);
    if (fx) {
      g.connect(this.delaySend);
      g.connect(this.verbSend);
    }
    o.start(when);
    o.stop(when + dur + 0.02);
  }
}
