import type { RemoteInput } from "@/game3d/engine";

const OVERRIDE = (import.meta.env.VITE_MQTT_URL as string | undefined) || new URLSearchParams(location.search).get("relay") || "";
// Public MQTT-over-WebSocket brokers relay the tiny control messages; no server of our own needed.
const BROKERS = OVERRIDE ? [OVERRIDE] : ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt", "wss://test.mosquitto.org:8081/mqtt"];

type Role = "tv" | "phone";

type Wire = RemoteInput & { role: Role; beat?: number };

export class RoomBus {
  private ws: WebSocket | null = null;
  private closed = false;
  private attempt = 0;
  private timer = 0;
  private ping = 0;
  private latest: Wire | null = null;
  private ready = false;
  private readonly room: string;
  private readonly role: Role;
  private readonly onPhone: (input: RemoteInput) => void;
  private readonly onStatus: (status: "connecting" | "linked" | "down") => void;

  constructor(
    room: string,
    role: Role,
    onPhone: (input: RemoteInput) => void,
    onStatus: (status: "connecting" | "linked" | "down") => void,
  ) {
    this.room = room;
    this.role = role;
    this.onPhone = onPhone;
    this.onStatus = onStatus;
  }

  start(): void {
    this.closed = false;
    this.onStatus("connecting");
    this.open();
  }

  publish(input: RemoteInput): void {
    this.latest = { ...input, role: this.role };
    this.flush();
  }

  close(): void {
    this.closed = true;
    this.ready = false;
    window.clearInterval(this.ping);
    window.clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }

  private open(): void {
    if (this.closed) return;
    const url = BROKERS[this.attempt % BROKERS.length]!;
    let sock: WebSocket;
    try {
      sock = new WebSocket(url, ["mqtt"]);
    } catch {
      this.retry();
      return;
    }
    this.ws = sock;
    this.rx = new Uint8Array(0);
    sock.binaryType = "arraybuffer";
    sock.onopen = () => {
      sock.send(connectPacket("mrp" + Math.random().toString(36).slice(2, 10)));
    };
    sock.onmessage = (ev) => {
      const bytes = new Uint8Array(ev.data as ArrayBuffer);
      this.ingest(sock, bytes);
    };
    sock.onerror = () => {};
    sock.onclose = () => {
      this.ready = false;
      if (!this.closed) this.retry();
    };
  }

  private retry(): void {
    if (this.closed) return;
    this.attempt += 1;
    if (this.attempt >= 6) this.onStatus("down");
    this.timer = window.setTimeout(() => this.open(), Math.min(4000, 400 * this.attempt));
  }

  private rx = new Uint8Array(0);

  /** MQTT packets can be split across (or packed into) WebSocket frames — buffer and parse whole packets. */
  private ingest(sock: WebSocket, chunk: Uint8Array): void {
    const bytes = this.rx.length ? concat([this.rx, chunk]) : chunk;
    let i = 0;
    while (i < bytes.length) {
      const type = bytes[i]! >> 4;
      const size = remLen(bytes, i + 1);
      if (!size) break;
      const start = size.next;
      const end = start + size.value;
      if (end > bytes.length) break;
      const body = bytes.subarray(start, end);
      if (type === 2 && body[1] === 0) {
        this.ready = true;
        this.attempt = 0;
        sock.send(subscribePacket(topic(this.room)));
        this.armPing(sock);
        this.flush();
        if (this.role === "tv") this.publish({ lane: null, duck: false, jumpSeq: 0 });
      } else if (type === 3) {
        const text = publishText(body);
        if (text) this.take(text);
      }
      i = end;
    }
    this.rx = i < bytes.length ? bytes.slice(i) : new Uint8Array(0);
  }

  private take(text: string): void {
    let msg: Wire;
    try {
      msg = JSON.parse(text) as Wire;
    } catch {
      return;
    }
    if (!msg || msg.role === this.role) return;
    if (msg.role === "tv") {
      this.onStatus("linked");
      return;
    }
    if (msg.role !== "phone") return;
    const lane = msg.lane === 0 || msg.lane === 1 || msg.lane === 2 ? msg.lane : null;
    this.onStatus("linked");
    const steps = Array.isArray(msg.steps) ? msg.steps.filter((n) => typeof n === "number" && n >= 0).slice(0, 2) : [];
    const xs = Array.isArray(msg.xs) ? msg.xs.filter((n) => typeof n === "number").slice(0, 2) : [];
    this.onPhone({
      lane,
      duck: Boolean(msg.duck),
      jumpSeq: typeof msg.jumpSeq === "number" ? msg.jumpSeq : 0,
      x: typeof msg.x === "number" ? Math.max(-1, Math.min(1, msg.x)) : 0,
      arms: msg.arms === 1 || msg.arms === 2 || msg.arms === 3 ? msg.arms : 0,
      steps,
      xs,
      calib: typeof msg.calib === "number" ? Math.max(0, Math.min(1, msg.calib)) : undefined,
      framing: typeof msg.framing === "string" ? msg.framing.slice(0, 16) : undefined,
      cmd: msg.cmd === "pause" || msg.cmd === "menu" ? msg.cmd : undefined,
      cmdSeq: typeof msg.cmdSeq === "number" ? msg.cmdSeq : undefined,
      ar: typeof msg.ar === "number" && msg.ar > 0.3 && msg.ar < 3 ? msg.ar : undefined,
      lm: Array.isArray(msg.lm)
        ? msg.lm
            .slice(0, 3)
            .filter((p) => Array.isArray(p) && p.length === 26 && p.every((n) => typeof n === "number" && n >= -1 && n <= 1000))
        : undefined,
    });
  }

  private armPing(sock: WebSocket): void {
    window.clearInterval(this.ping);
    this.ping = window.setInterval(() => {
      if (sock.readyState === WebSocket.OPEN) sock.send(new Uint8Array([0xc0, 0x00]));
      if (this.role === "tv") this.publish({ lane: null, duck: false, jumpSeq: 0 });
    }, 4000);
  }

  private flush(): void {
    const sock = this.ws;
    if (!this.ready || !this.latest || sock?.readyState !== WebSocket.OPEN) return;
    sock.send(publishPacket(topic(this.room), JSON.stringify(this.latest)));
  }
}

function topic(room: string): string {
  return "motionrunner/v2/" + room.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function str(value: string): Uint8Array {
  const raw = new TextEncoder().encode(value);
  const out = new Uint8Array(2 + raw.length);
  out[0] = raw.length >> 8;
  out[1] = raw.length & 255;
  out.set(raw, 2);
  return out;
}

function packet(type: number, body: Uint8Array): Uint8Array {
  const rl: number[] = [];
  let n = body.length;
  do {
    let digit = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) digit |= 128;
    rl.push(digit);
  } while (n > 0);
  const out = new Uint8Array(1 + rl.length + body.length);
  out[0] = type;
  out.set(rl, 1);
  out.set(body, 1 + rl.length);
  return out;
}

function connectPacket(id: string): Uint8Array {
  return packet(0x10, concat([str("MQTT"), new Uint8Array([4, 2, 0, 30]), str(id)]));
}

function subscribePacket(name: string): Uint8Array {
  return packet(0x82, concat([new Uint8Array([0, 1]), str(name), new Uint8Array([0])]));
}

function publishPacket(name: string, payload: string): Uint8Array {
  return packet(0x30, concat([str(name), new TextEncoder().encode(payload)]));
}

function remLen(bytes: Uint8Array, at: number): { value: number; next: number } | null {
  let value = 0;
  let mul = 1;
  let i = at;
  for (let n = 0; n < 4; n += 1) {
    const b = bytes[i];
    if (b === undefined) return null;
    i += 1;
    value += (b & 127) * mul;
    if ((b & 128) === 0) return { value, next: i };
    mul *= 128;
  }
  return null;
}

function publishText(body: Uint8Array): string | null {
  if (body.length < 2) return null;
  const len = (body[0]! << 8) | body[1]!;
  const start = 2 + len;
  if (start > body.length) return null;
  return new TextDecoder().decode(body.subarray(start));
}
