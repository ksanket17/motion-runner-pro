import { Music, type MusicState } from "@/game/music";
import { KidsMusic, type KidsMusicState } from "@/game/kids-music";

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private sfx: GainNode | null = null;
  private sfxVol = 0.85;
  private musicVol = 0.55;
  private nextBeat = 0;
  private step = 0;
  private musicDuck = 1;
  private track: Music | null = null;
  private kidsTrack: KidsMusic | null = null;

  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: "interactive" });
      this.master = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.sfx = this.ctx.createGain();
      this.music.connect(this.master);
      this.sfx.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.track = new Music(this.ctx, this.music);
      this.kidsTrack = new KidsMusic(this.ctx, this.music);
      this.apply();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setSfx(v: number): void {
    this.sfxVol = v;
    this.apply();
  }

  setMusic(v: number): void {
    this.musicVol = v;
    this.apply();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  close(): void {
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close();
  }

  /** Drive the adaptive soundtrack (call every frame). */
  score(state: MusicState): void {
    if (!this.track || !this.ctx || this.ctx.state !== "running") return;
    this.track.update({ ...state, on: state.on && this.musicVol > 0.01 });
  }

  /** Drive the kids soundtrack (call every frame). */
  kids(state: KidsMusicState): void {
    if (!this.kidsTrack || !this.ctx || this.ctx.state !== "running") return;
    this.kidsTrack.update({ ...state, on: state.on && this.musicVol > 0.01 });
  }

  /** Legacy simple beat (used by Spot Sprint). */
  tick(speed: number, playing: boolean): void {
    if (!this.ctx || !this.music || !playing || this.musicVol < 0.01) return;
    const bpm = 92 + Math.min(1, speed - 1) * 36;
    const spb = 60 / bpm / 2;
    const t = this.ctx.currentTime;
    if (this.nextBeat < t - 0.05) this.nextBeat = t + 0.02;
    let guard = 0;
    while (this.nextBeat < t + 0.18 && guard < 8) {
      this.schedule(this.nextBeat, this.step);
      this.step = (this.step + 1) % 16;
      this.nextBeat += spb;
      guard += 1;
    }
  }

  duck(): void {
    if (!this.music || !this.ctx) return;
    this.musicDuck = 0.25;
    this.apply();
    const back = () => {
      this.musicDuck = 1;
      this.apply();
    };
    window.setTimeout(back, 700);
  }

  jump(): void {
    this.tone({ type: "sine", f0: 170, f1: 520, dur: 0.14, gain: 0.18 });
  }

  land(): void {
    this.noise(0.08, 0.12, 180);
  }

  coin(): void {
    this.tone({ type: "square", f0: 680, f1: 980, dur: 0.07, gain: 0.06 });
    this.tone({ type: "sine", f0: 980, f1: 1320, dur: 0.09, gain: 0.05, delay: 0.04 });
  }

  power(): void {
    this.tone({ type: "triangle", f0: 320, f1: 640, dur: 0.12, gain: 0.1 });
    this.tone({ type: "sine", f0: 640, f1: 960, dur: 0.16, gain: 0.08, delay: 0.08 });
  }

  near(): void {
    this.tone({ type: "sawtooth", f0: 240, f1: 180, dur: 0.1, gain: 0.04 });
  }

  lane(): void {
    this.noise(0.07, 0.05, 900);
  }

  crash(): void {
    this.noise(0.32, 0.35, 120);
    this.tone({ type: "sine", f0: 90, f1: 40, dur: 0.28, gain: 0.22 });
    this.duck();
  }

  ui(): void {
    this.tone({ type: "sine", f0: 520, f1: 740, dur: 0.05, gain: 0.05 });
  }

  // ── kids games ──
  pop(i = 0): void {
    const f = 520 * 2 ** (((i * 5) % 12) / 12);
    this.tone({ type: "sine", f0: f, f1: f * 2.2, dur: 0.09, gain: 0.16 });
    this.noise(0.03, 0.06, 4000);
  }

  slice(): void {
    this.noise(0.12, 0.14, 2600);
    this.tone({ type: "triangle", f0: 900, f1: 300, dur: 0.12, gain: 0.06 });
  }

  splat(): void {
    this.noise(0.18, 0.1, 700);
  }

  oops(): void {
    this.tone({ type: "sine", f0: 300, f1: 120, dur: 0.35, gain: 0.14 });
  }

  star(): void {
    [0, 0.07, 0.14, 0.21].forEach((d, i) => this.tone({ type: "triangle", f0: 784 * 2 ** ([0, 4, 7, 12][i]! / 12), f1: 784 * 2 ** ([0, 4, 7, 12][i]! / 12), dur: 0.18, gain: 0.09, delay: d }));
  }

  cheer(): void {
    [0, 0.1, 0.2, 0.3, 0.45].forEach((d, i) => this.tone({ type: "square", f0: 523 * 2 ** ([0, 4, 7, 12, 16][i]! / 12), f1: 523 * 2 ** ([0, 4, 7, 12, 16][i]! / 12), dur: 0.22, gain: 0.06, delay: d }));
    this.noise(0.6, 0.05, 6000);
  }

  bonk(): void {
    this.tone({ type: "triangle", f0: 420, f1: 160, dur: 0.14, gain: 0.16 });
    this.tone({ type: "sine", f0: 900, f1: 1400, dur: 0.06, gain: 0.06, delay: 0.03 });
  }

  roar(): void {
    this.noise(0.6, 0.16, 300);
    this.tone({ type: "sawtooth", f0: 110, f1: 70, dur: 0.6, gain: 0.08 });
  }

  beepBoop(): void {
    this.tone({ type: "square", f0: 880, f1: 880, dur: 0.06, gain: 0.04 });
    this.tone({ type: "square", f0: 660, f1: 660, dur: 0.06, gain: 0.04, delay: 0.08 });
  }

  whistle(): void {
    this.tone({ type: "sine", f0: 2200, f1: 2500, dur: 0.25, gain: 0.06 });
  }

  kickBall(): void {
    this.tone({ type: "sine", f0: 180, f1: 60, dur: 0.12, gain: 0.18 });
    this.noise(0.05, 0.08, 1500);
  }

  crowd(): void {
    this.noise(1.2, 0.12, 900);
    this.noise(0.9, 0.06, 3000);
  }

  sparkle(): void {
    [0, 0.05, 0.1].forEach((d, i) => this.tone({ type: "sine", f0: 1568 * 2 ** (i * 4 / 12), f1: 1568 * 2 ** (i * 4 / 12), dur: 0.12, gain: 0.04, delay: d }));
  }

  /** Audio clock + upcoming beat times from the kids soundtrack (for Dance Party). */
  now(): number {
    return this.ctx?.currentTime ?? performance.now() / 1000;
  }

  beats(n: number): { times: number[]; beat: number } {
    if (!this.kidsTrack || !this.ctx || this.ctx.state !== "running") return { times: [], beat: 0.5 };
    return { times: this.kidsTrack.upcomingBeats(n), beat: this.kidsTrack.beatLength };
  }

  whoosh(): void {
    this.noise(0.25, 0.06, 1200);
  }

  stumble(): void {
    this.noise(0.14, 0.22, 260);
    this.tone({ type: "square", f0: 220, f1: 110, dur: 0.18, gain: 0.08 });
  }

  slide(): void {
    this.noise(0.22, 0.07, 1800);
  }

  horn(): void {
    this.tone({ type: "sawtooth", f0: 233, f1: 228, dur: 0.6, gain: 0.07 });
    this.tone({ type: "sawtooth", f0: 294, f1: 290, dur: 0.6, gain: 0.05 });
  }

  beep(go: boolean): void {
    this.tone({ type: "square", f0: go ? 880 : 440, f1: go ? 900 : 445, dur: go ? 0.28 : 0.12, gain: 0.07 });
  }

  mission(): void {
    [0, 0.08, 0.16].forEach((d, i) => this.tone({ type: "triangle", f0: 523 * 2 ** (i * 4 / 12), f1: 523 * 2 ** (i * 4 / 12), dur: 0.14, gain: 0.08, delay: d }));
  }

  private apply(): void {
    if (!this.ctx || !this.master || !this.music || !this.sfx) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(0.9, now, 0.02);
    this.sfx.gain.setTargetAtTime(this.sfxVol * this.sfxVol, now, 0.02);
    this.music.gain.setTargetAtTime(this.musicVol * this.musicVol * this.musicDuck, now, 0.03);
  }

  private schedule(when: number, step: number): void {
    if (!this.ctx || !this.music) return;
    const bass = [0, 0, 7, 0, 3, 3, 10, 7];
    const note = bass[step % 8] ?? 0;
    if (step % 2 === 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      const freq = 55 * 2 ** (note / 12);
      osc.frequency.setValueAtTime(freq, when);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(0.18, when + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
      osc.connect(g);
      g.connect(this.music);
      osc.start(when);
      osc.stop(when + 0.2);
    }
    if (step % 2 === 1) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440 * 2 ** (((step * 5) % 12) / 12), when);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(0.04, when + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
      osc.connect(g);
      g.connect(this.music);
      osc.start(when);
      osc.stop(when + 0.07);
    }
    if (step % 4 === 0) this.noiseAt(when, 0.03, 0.04, 2000);
  }

  private tone(opts: {
    type: OscillatorType;
    f0: number;
    f1: number;
    dur: number;
    gain: number;
    delay?: number;
  }): void {
    if (!this.ctx || !this.sfx || this.sfxVol < 0.01) return;
    const t = this.ctx.currentTime + (opts.delay ?? 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = opts.type;
    const rate = 1 + (Math.random() * 2 - 1) * 0.06;
    osc.frequency.setValueAtTime(opts.f0 * rate, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.f1 * rate), t + opts.dur);
    g.gain.setValueAtTime(opts.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    osc.connect(g);
    g.connect(this.sfx);
    osc.start(t);
    osc.stop(t + opts.dur + 0.02);
  }

  private noise(dur: number, gain: number, hp: number): void {
    if (!this.ctx) return;
    this.noiseAt(this.ctx.currentTime, dur, gain, hp);
  }

  private noiseAt(when: number, dur: number, gain: number, hp: number): void {
    if (!this.ctx || !this.sfx || this.sfxVol < 0.01) return;
    const sr = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * dur));
    const buffer = this.ctx.createBuffer(1, len, sr);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = hp;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfx);
    src.start(when);
    src.stop(when + dur + 0.01);
  }
}
