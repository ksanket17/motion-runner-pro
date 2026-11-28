/**
 * Kids soundtrack — three original songs written for the games, played by a
 * small Web Audio band (FM marimba/bells, funky clav, disco strings, warm bass,
 * full drum kit with swing and sidechain "pump").
 *
 * Each song has an 8-bar progression and sections:
 *   intro  pads + bells (menus, demos)
 *   A      full band with the main tune
 *   B      chorus: tune up an octave, counter-melody, extra percussion
 *   hurry  last seconds: chorus + tambourine, a touch faster
 */

export type SongId = "menu" | "bubbles" | "fruit" | "copy" | "anthem";
export type KidsMusicState = { song: SongId; level: 0 | 1 | 2 | 3; muffle: boolean; on: boolean };

type Note = [step: number, midi: number, len: number]; // step = 16th within the 8-bar loop (0–127)
type Song = {
  tempo: number;
  swing: number; // 0 … 0.3 delay of off 16ths
  chords: number[][]; // 8 bars of voicings
  roots: number[]; // 8 bass roots
  bass: (bar: number, step: number, root: number) => number | null; // returns midi or null
  lead: Note[];
  leadVoice: "marimba" | "clav" | "disco" | "brass";
  counter: "bells" | "arp" | "stabs";
  kit: "bouncy" | "funk" | "disco" | "stomp";
};

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
const bars = (rows: [number, number, number][][]): Note[] => rows.flatMap((r, b) => r.map(([s, m, l]) => [b * 16 + s, m, l] as Note));

// ── Song 1: "Bubble Bounce" — F major, bouncy marimba ──
const BUBBLES: Song = {
  tempo: 112,
  swing: 0.18,
  chords: [
    [53, 57, 60],
    [52, 55, 60],
    [50, 53, 57],
    [50, 53, 58],
    [53, 57, 60],
    [52, 55, 60],
    [50, 53, 58],
    [52, 55, 60, 58],
  ],
  roots: [41, 40, 38, 34, 41, 36, 34, 36],
  bass: (_b, s, r) => (s === 0 ? r : s === 6 ? r + 12 : s === 8 ? r + 7 : s === 12 ? r : s === 14 ? r + 12 : null),
  lead: bars([
    [[0, 72, 2], [2, 69, 2], [4, 72, 2], [6, 77, 4], [10, 76, 2], [12, 74, 2], [14, 72, 2]],
    [[0, 67, 2], [2, 72, 2], [4, 76, 4], [8, 74, 2], [10, 72, 2], [12, 67, 4]],
    [[0, 69, 2], [2, 74, 2], [4, 77, 4], [8, 76, 2], [10, 74, 2], [12, 69, 4]],
    [[0, 70, 2], [2, 74, 2], [4, 77, 2], [6, 74, 2], [8, 72, 6]],
    [[0, 72, 2], [2, 69, 2], [4, 72, 2], [6, 77, 4], [10, 79, 2], [12, 81, 4]],
    [[0, 79, 2], [2, 76, 2], [4, 72, 4], [8, 76, 2], [10, 79, 2], [12, 84, 4]],
    [[0, 82, 4], [4, 81, 2], [6, 79, 2], [8, 77, 2], [10, 74, 2], [12, 77, 4]],
    [[0, 76, 4], [4, 74, 2], [6, 76, 2], [8, 72, 8]],
  ]),
  leadVoice: "marimba",
  counter: "bells",
  kit: "bouncy",
};

// ── Song 2: "Fruit Funk" — E minor, syncopated clav + slap bass ──
const FRUIT: Song = {
  tempo: 122,
  swing: 0.12,
  chords: [
    [52, 55, 59, 62],
    [48, 52, 55, 59],
    [55, 59, 62],
    [50, 54, 57],
    [52, 55, 59, 62],
    [48, 52, 55, 59],
    [57, 60, 64, 67],
    [51, 54, 57, 59],
  ],
  roots: [40, 36, 43, 38, 40, 36, 45, 47],
  bass: (_b, s, r) => ({ 0: r, 3: r + 12, 6: r + 7, 8: r, 10: r + 12, 11: r + 10, 14: r + 7 } as Record<number, number>)[s] ?? null,
  lead: bars([
    [[0, 76, 1], [2, 79, 1], [3, 81, 2], [6, 83, 2], [8, 81, 1], [10, 79, 1], [11, 76, 3]],
    [[0, 76, 1], [2, 79, 1], [3, 83, 2], [6, 84, 2], [8, 83, 1], [10, 79, 1], [12, 76, 2]],
    [[0, 74, 1], [2, 79, 1], [3, 83, 2], [6, 86, 2], [8, 83, 1], [10, 81, 1], [12, 79, 2]],
    [[0, 78, 2], [2, 81, 1], [4, 86, 2], [7, 85, 1], [8, 81, 2], [12, 78, 2]],
    [[0, 76, 1], [2, 79, 1], [3, 81, 2], [6, 83, 2], [8, 81, 1], [10, 79, 1], [11, 76, 3]],
    [[0, 76, 1], [2, 79, 1], [3, 83, 2], [6, 84, 2], [8, 83, 1], [10, 79, 1], [12, 76, 2]],
    [[0, 81, 1], [2, 84, 1], [3, 88, 2], [6, 86, 1], [8, 84, 1], [10, 81, 2], [12, 79, 2]],
    [[0, 78, 2], [2, 81, 2], [4, 83, 2], [6, 87, 2], [8, 90, 4], [12, 83, 2]],
  ]),
  leadVoice: "clav",
  counter: "arp",
  kit: "funk",
};

// ── Song 3: "Copy Disco" — A minor, octave bass + string stabs ──
const COPY: Song = {
  tempo: 118,
  swing: 0,
  chords: [
    [57, 60, 64],
    [53, 57, 60],
    [55, 60, 64],
    [55, 59, 62],
    [57, 60, 64],
    [53, 57, 60],
    [50, 53, 57],
    [52, 56, 59],
  ],
  roots: [33, 29, 36, 31, 33, 29, 38, 40],
  bass: (_b, s, r) => (s % 2 === 0 ? (s % 4 === 0 ? r : r + 12) : null),
  lead: bars([
    [[0, 76, 2], [2, 81, 2], [4, 84, 2], [6, 83, 2], [8, 81, 4], [12, 76, 2], [14, 79, 2]],
    [[0, 81, 4], [4, 79, 2], [6, 77, 2], [8, 76, 4], [12, 72, 4]],
    [[0, 79, 2], [2, 84, 2], [4, 88, 2], [6, 86, 2], [8, 84, 4], [12, 79, 4]],
    [[0, 83, 4], [4, 81, 2], [6, 79, 2], [8, 74, 8]],
    [[0, 76, 2], [2, 81, 2], [4, 84, 2], [6, 83, 2], [8, 81, 4], [12, 76, 2], [14, 79, 2]],
    [[0, 81, 2], [2, 84, 2], [4, 89, 4], [8, 88, 2], [10, 86, 2], [12, 84, 4]],
    [[0, 86, 2], [2, 84, 2], [4, 81, 4], [8, 77, 2], [10, 81, 2], [12, 86, 4]],
    [[0, 83, 4], [4, 80, 4], [8, 76, 4], [12, 71, 4]],
  ]),
  leadVoice: "disco",
  counter: "stabs",
  kit: "disco",
};

// ── Song 4: "Goal Anthem" — D major stadium stomp, brass lead ──
const ANTHEM: Song = {
  tempo: 108,
  swing: 0,
  chords: [
    [50, 54, 57],
    [49, 52, 57],
    [47, 50, 54],
    [43, 47, 50],
    [50, 54, 57],
    [49, 52, 57],
    [43, 47, 50],
    [45, 49, 52],
  ],
  roots: [38, 33, 35, 31, 38, 33, 31, 33],
  bass: (_b, s, r) => (s % 4 === 0 ? r : s % 4 === 2 ? r + 12 : null),
  lead: bars([
    [[0, 74, 3], [4, 78, 3], [8, 81, 4], [12, 78, 4]],
    [[0, 76, 3], [4, 73, 3], [8, 76, 4], [12, 81, 4]],
    [[0, 78, 3], [4, 74, 3], [8, 78, 4], [12, 83, 4]],
    [[0, 81, 6], [8, 79, 4], [12, 78, 4]],
    [[0, 74, 3], [4, 78, 3], [8, 81, 4], [12, 86, 4]],
    [[0, 85, 3], [4, 81, 3], [8, 85, 4], [12, 88, 4]],
    [[0, 86, 4], [4, 83, 4], [8, 79, 4], [12, 83, 4]],
    [[0, 81, 8], [8, 76, 4], [12, 73, 4]],
  ]),
  leadVoice: "brass",
  counter: "bells",
  kit: "stomp",
};

const SONGS: Record<Exclude<SongId, "menu">, Song> = { bubbles: BUBBLES, fruit: FRUIT, copy: COPY, anthem: ANTHEM };

export class KidsMusic {
  private out: GainNode;
  private pump: GainNode; // sidechained bus (bass, pads, lead)
  private drums: GainNode;
  private filter: BiquadFilterNode;
  private delaySend: GainNode;
  private verbSend: GainNode;
  private noise: AudioBuffer;
  private next = 0;
  private step = 0; // 0–127
  private songId: SongId = "menu";
  private level: 0 | 1 | 2 | 3 = 0;
  private section: "intro" | "A" | "B" | "hurry" = "intro";
  private loops = 0;
  private wasOn = false;

  constructor(
    private ctx: AudioContext,
    dest: AudioNode,
  ) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 18000;
    this.out = ctx.createGain();
    this.out.gain.value = 0.85;
    this.pump = ctx.createGain();
    this.drums = ctx.createGain();
    this.pump.connect(this.out);
    this.drums.connect(this.out);
    this.out.connect(this.filter);
    this.filter.connect(comp);
    comp.connect(dest);

    const delay = ctx.createDelay(1);
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const dlp = ctx.createBiquadFilter();
    dlp.type = "lowpass";
    dlp.frequency.value = 3500;
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 0.22;
    this.delaySend.connect(delay);
    delay.connect(dlp);
    dlp.connect(fb);
    fb.connect(delay);
    dlp.connect(this.out);
    delay.delayTime.value = 0.38;
    this.delayNode = delay;

    const verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 1.8);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
    }
    verb.buffer = ir;
    this.verbSend = ctx.createGain();
    this.verbSend.gain.value = 0.2;
    this.verbSend.connect(verb);
    verb.connect(this.out);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i += 1) nd[i] = Math.random() * 2 - 1;
  }

  private delayNode: DelayNode;
  private spbNow = 0.13;
  private playing = false;

  /** Audio-clock times of the next `n` beats (quarter notes), or [] when the music is off. */
  upcomingBeats(n: number): number[] {
    if (!this.playing) return [];
    const out: number[] = [];
    const first = Math.ceil(this.step / 4) * 4;
    for (let k = 0; k < n; k += 1) out.push(this.next + (first - this.step + k * 4) * this.spbNow);
    return out;
  }

  get beatLength(): number {
    return this.spbNow * 4;
  }

  private get song(): Song {
    return this.songId === "menu" ? BUBBLES : SONGS[this.songId];
  }

  update(s: KidsMusicState): void {
    const t = this.ctx.currentTime;
    if (!s.on) {
      this.wasOn = false;
      this.playing = false;
      this.out.gain.setTargetAtTime(0, t, 0.15);
      return;
    }
    this.out.gain.setTargetAtTime(0.85, t, 0.2);
    if (s.song !== this.songId) {
      // new song: restart at the top of the loop
      this.songId = s.song;
      this.step = 0;
      this.loops = 0;
      this.next = t + 0.08;
    }
    this.level = s.level;
    if (!this.wasOn) {
      this.next = t + 0.08;
      this.wasOn = true;
    }
    this.filter.frequency.setTargetAtTime(s.muffle ? 600 : 18000, t, s.muffle ? 0.06 : 0.3);
    const song = this.song;
    const tempo = song.tempo * (this.songId === "menu" ? 0.9 : 1) + (this.level === 3 ? 8 : 0);
    const spb = 60 / tempo / 4;
    this.spbNow = spb;
    this.playing = true;
    this.delayNode.delayTime.setTargetAtTime(spb * 3, t, 0.1);
    if (this.next < t - 0.2) this.next = t + 0.05;
    let guard = 0;
    while (this.next < t + 0.16 && guard < 16) {
      if (this.step === 0) this.pickSection();
      const swing = this.step % 2 === 1 ? song.swing * spb : 0;
      this.play(this.next + swing, spb, song);
      this.step = (this.step + 1) % 128;
      if (this.step === 0) this.loops += 1;
      this.next += spb;
      guard += 1;
    }
  }

  private pickSection(): void {
    const prev = this.section;
    if (this.songId === "menu" || this.level === 0) this.section = "intro";
    else if (this.level === 3) this.section = "hurry";
    else if (this.level === 1) this.section = "A";
    else this.section = this.loops % 2 === 0 ? "A" : "B";
    if (prev !== this.section && this.section !== "intro") this.crash(this.next);
  }

  private play(when: number, spb: number, song: Song): void {
    const st = this.step;
    const bar = Math.floor(st / 16);
    const s16 = st % 16;
    const sec = this.section;
    const full = sec !== "intro";
    const big = sec === "B" || sec === "hurry";

    // pads (every bar)
    if (s16 === 0) this.pad(when, song.chords[bar]!, spb * 16, full ? 0.03 : 0.045);

    // drums
    if (full) {
      const kit = song.kit;
      const kick = kit === "funk" ? s16 === 0 || s16 === 7 || s16 === 10 : kit === "stomp" ? s16 % 8 === 0 || s16 % 8 === 2 : s16 % 4 === 0;
      if (kick) {
        this.kick(when);
        this.duck(when, spb);
      }
      if (kit === "stomp") {
        if (s16 % 8 === 4) {
          this.clap(when, 0.24);
          this.snare(when, 0.12);
        }
      } else if (s16 === 4 || s16 === 12) {
        this.snare(when, kit === "disco" ? 0.18 : 0.24);
        if (kit !== "funk") this.clap(when, 0.16);
      }
      if (kit === "disco") {
        if (s16 % 4 === 2) this.hat(when, 0.09, 0.12); // open offbeat hats
        else if (s16 % 2 === 1) this.hat(when, 0.03, 0.04);
      } else if (s16 % 2 === 1 || big) this.hat(when, 0.03, s16 % 4 === 2 ? 0.07 : 0.045);
      if (big && s16 % 2 === 0) this.shaker(when);
      if (sec === "hurry") this.tamb(when, s16 % 4 === 2 ? 0.08 : 0.04);
      // fill into the next loop
      if (bar === 7 && s16 >= 12) this.snare(when, 0.12 + (s16 - 12) * 0.03);
    }

    // bass
    if (full) {
      const n = song.bass(bar, s16, song.roots[bar]!);
      if (n !== null) this.bass(when, mtof(n), spb * (song.kit === "disco" ? 1.6 : 1.4), song.kit === "funk");
    } else if (s16 === 0) this.bass(when, mtof(song.roots[bar]!), spb * 12, false, 0.12);

    // main tune
    for (const [ns, m, len] of song.lead) {
      if (ns !== st) continue;
      if (!full) {
        // menus: gentle bells play just the first note of each phrase
        if (ns % 8 === 0) this.bell(when, mtof(m + 12), spb * len * 1.5, 0.04);
        continue;
      }
      const up = big ? 12 : 0;
      if (song.leadVoice === "marimba") this.marimba(when, mtof(m + up), 0.12);
      else if (song.leadVoice === "clav") this.clav(when, mtof(m), spb * len, 0.09);
      else if (song.leadVoice === "brass") this.brass(when, mtof(m), spb * len, big ? 0.075 : 0.06);
      else this.disco(when, mtof(m + (big ? 12 : 0)), spb * len, 0.07);
      if (big && song.leadVoice !== "marimba") this.bell(when, mtof(m + 12), spb * len, 0.025);
    }

    // counter-melody
    if (big) {
      const ch = song.chords[bar]!;
      if (song.counter === "bells" && s16 % 4 === 2) this.bell(when, mtof(ch[(s16 / 4) % ch.length | 0]! + 24), spb * 3, 0.04);
      if (song.counter === "arp" && s16 % 2 === 0) this.pluck(when, mtof(ch[(s16 / 2) % ch.length]! + 12), spb * 1.2, 0.035);
    }
    if (full && song.counter === "stabs" && (s16 === 2 || s16 === 6 || s16 === 10 || s16 === 14)) this.stab(when, song.chords[bar]!, spb * 1.4, big ? 0.05 : 0.035);
  }

  // ───────── instruments ─────────

  private env(g: GainNode, when: number, peak: number, attack: number, dur: number): void {
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  }

  /** FM marimba: woody, bouncy. */
  private marimba(when: number, f: number, gain: number): void {
    const c = this.ctx.createOscillator();
    const m = this.ctx.createOscillator();
    const mg = this.ctx.createGain();
    const g = this.ctx.createGain();
    c.frequency.value = f;
    m.frequency.value = f * 4;
    mg.gain.setValueAtTime(f * 2.2, when);
    mg.gain.exponentialRampToValueAtTime(1, when + 0.08);
    m.connect(mg);
    mg.connect(c.frequency);
    c.connect(g);
    this.env(g, when, gain, 0.004, 0.45);
    g.connect(this.pump);
    g.connect(this.verbSend);
    g.connect(this.delaySend);
    c.start(when);
    m.start(when);
    c.stop(when + 0.5);
    m.stop(when + 0.5);
  }

  /** FM bell: sparkly. */
  private bell(when: number, f: number, dur: number, gain: number): void {
    const c = this.ctx.createOscillator();
    const m = this.ctx.createOscillator();
    const mg = this.ctx.createGain();
    const g = this.ctx.createGain();
    c.frequency.value = f;
    m.frequency.value = f * 3.5;
    mg.gain.setValueAtTime(f * 1.5, when);
    mg.gain.exponentialRampToValueAtTime(f * 0.1, when + Math.max(0.3, dur));
    m.connect(mg);
    mg.connect(c.frequency);
    c.connect(g);
    this.env(g, when, gain, 0.003, Math.max(0.6, dur * 1.5));
    g.connect(this.out);
    g.connect(this.verbSend);
    g.connect(this.delaySend);
    c.start(when);
    m.start(when);
    c.stop(when + Math.max(0.6, dur * 1.5) + 0.05);
    m.stop(when + Math.max(0.6, dur * 1.5) + 0.05);
  }

  /** Funky clavinet-ish pluck. */
  private clav(when: number, f: number, dur: number, gain: number): void {
    const o = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = "square";
    o.frequency.value = f;
    bp.type = "bandpass";
    bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(f * 6, when);
    bp.frequency.exponentialRampToValueAtTime(f * 1.5, when + 0.15);
    o.connect(bp);
    bp.connect(g);
    this.env(g, when, gain * 2.2, 0.003, Math.min(0.35, dur + 0.05));
    g.connect(this.pump);
    g.connect(this.delaySend);
    o.start(when);
    o.stop(when + 0.4);
  }

  /** Disco lead: two detuned saws, soft filter, a little vibrato. */
  private disco(when: number, f: number, dur: number, gain: number): void {
    const g = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(4200, when);
    lp.frequency.exponentialRampToValueAtTime(1600, when + dur);
    const lfo = this.ctx.createOscillator();
    const lg = this.ctx.createGain();
    lfo.frequency.value = 5.5;
    lg.gain.value = 6;
    lfo.connect(lg);
    for (const det of [-8, 8]) {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = det;
      lg.connect(o.detune);
      o.connect(lp);
      o.start(when);
      o.stop(when + dur + 0.2);
    }
    lp.connect(g);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.02);
    g.gain.setValueAtTime(gain, when + Math.max(0.03, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.15);
    g.connect(this.pump);
    g.connect(this.verbSend);
    g.connect(this.delaySend);
    lfo.start(when);
    lfo.stop(when + dur + 0.2);
  }

  /** Bright brass: saws with a fast filter "blat". */
  private brass(when: number, f: number, dur: number, gain: number): void {
    const g = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(600, when);
    lp.frequency.exponentialRampToValueAtTime(3800, when + 0.06);
    lp.frequency.exponentialRampToValueAtTime(1800, when + Math.max(0.1, dur));
    for (const [mul, det] of [[1, -5], [1, 5], [2, 0]] as const) {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f * mul;
      o.detune.value = det;
      o.connect(lp);
      o.start(when);
      o.stop(when + dur + 0.2);
    }
    lp.connect(g);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.03);
    g.gain.setValueAtTime(gain * 0.8, when + Math.max(0.04, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.15);
    g.connect(this.pump);
    g.connect(this.verbSend);
    g.connect(this.delaySend);
  }

  private pluck(when: number, f: number, dur: number, gain: number): void {
    const o = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = "triangle";
    o.frequency.value = f;
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(5000, when);
    lp.frequency.exponentialRampToValueAtTime(800, when + dur);
    o.connect(lp);
    lp.connect(g);
    this.env(g, when, gain, 0.004, dur);
    g.connect(this.pump);
    g.connect(this.delaySend);
    o.start(when);
    o.stop(when + dur + 0.02);
  }

  private pad(when: number, notes: number[], dur: number, gain: number): void {
    const g = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1600;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.25);
    g.gain.setValueAtTime(gain, when + dur - 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.1);
    g.connect(lp);
    lp.connect(this.pump);
    lp.connect(this.verbSend);
    for (const n of notes) {
      for (const det of [-6, 6]) {
        const o = this.ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = mtof(n);
        o.detune.value = det;
        o.connect(g);
        o.start(when);
        o.stop(when + dur + 0.15);
      }
    }
  }

  private stab(when: number, notes: number[], dur: number, gain: number): void {
    const g = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(5000, when);
    lp.frequency.exponentialRampToValueAtTime(1200, when + dur);
    this.env(g, when, gain, 0.01, dur);
    g.connect(lp);
    lp.connect(this.pump);
    lp.connect(this.verbSend);
    for (const n of notes) {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = mtof(n + 12);
      o.connect(g);
      o.start(when);
      o.stop(when + dur + 0.02);
    }
  }

  private bass(when: number, f: number, dur: number, slap: boolean, gain = 0.2): void {
    const o = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = "sawtooth";
    o.frequency.value = f;
    sub.type = "sine";
    sub.frequency.value = f;
    lp.type = "lowpass";
    lp.Q.value = slap ? 6 : 3;
    lp.frequency.setValueAtTime(slap ? 2400 : 1200, when);
    lp.frequency.exponentialRampToValueAtTime(220, when + dur);
    o.connect(lp);
    sub.connect(g);
    lp.connect(g);
    this.env(g, when, gain, 0.006, dur);
    g.connect(this.pump);
    o.start(when);
    sub.start(when);
    o.stop(when + dur + 0.02);
    sub.stop(when + dur + 0.02);
  }

  private duck(when: number, spb: number): void {
    const p = this.pump.gain;
    p.cancelScheduledValues(when);
    p.setValueAtTime(0.5, when);
    p.linearRampToValueAtTime(1, when + spb * 2.5);
  }

  private kick(when: number): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(160, when);
    o.frequency.exponentialRampToValueAtTime(45, when + 0.1);
    g.gain.setValueAtTime(0.75, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.3);
    o.connect(g);
    g.connect(this.drums);
    o.start(when);
    o.stop(when + 0.32);
    this.noiseHit(when, 0.012, 0.15, "highpass", 3000, this.drums); // click
  }

  private snare(when: number, gain: number): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(200, when);
    o.frequency.exponentialRampToValueAtTime(140, when + 0.08);
    this.env(g, when, gain * 0.6, 0.002, 0.12);
    o.connect(g);
    g.connect(this.drums);
    o.start(when);
    o.stop(when + 0.14);
    this.noiseHit(when, 0.16, gain, "bandpass", 2200, this.drums, true);
  }

  private clap(when: number, gain: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    for (const off of [0, 0.011, 0.022]) {
      g.gain.setValueAtTime(gain, when + off);
      g.gain.exponentialRampToValueAtTime(gain * 0.1, when + off + 0.01);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.drums);
    g.connect(this.verbSend);
    src.start(when, Math.random() * 0.5);
    src.stop(when + 0.2);
  }

  private hat(when: number, dur: number, gain: number): void {
    this.noiseHit(when, dur, gain, "highpass", 8000, this.drums);
  }

  private shaker(when: number): void {
    this.noiseHit(when, 0.05, 0.035, "bandpass", 6000, this.drums);
  }

  private tamb(when: number, gain: number): void {
    this.noiseHit(when, 0.07, gain, "bandpass", 9000, this.drums);
  }

  private crash(when: number): void {
    this.noiseHit(when, 1.4, 0.07, "highpass", 5000, this.drums, true);
  }

  private noiseHit(when: number, dur: number, gain: number, type: BiquadFilterType, f: number, dest: AudioNode, verb = false): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    if (verb) g.connect(this.verbSend);
    src.start(when, Math.random() * 0.5);
    src.stop(when + dur + 0.02);
  }
}
