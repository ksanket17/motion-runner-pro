/** Friendly spoken prompts (kids can't read yet). Silently does nothing where unsupported. */
let enabled = true;
let voice: SpeechSynthesisVoice | null = null;

function pickVoice(): void {
  try {
    const vs = window.speechSynthesis?.getVoices() ?? [];
    voice =
      vs.find((v) => /en-GB/i.test(v.lang) && /female|Serena|Kate|Libby|Sonia/i.test(v.name)) ??
      vs.find((v) => /en-GB/i.test(v.lang)) ??
      vs.find((v) => /^en/i.test(v.lang)) ??
      null;
  } catch {
    voice = null;
  }
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  pickVoice();
  window.speechSynthesis.onvoiceschanged = pickVoice;
}

export function setVoice(on: boolean): void {
  enabled = on;
  if (!on) window.speechSynthesis?.cancel();
}

export function say(text: string): void {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "en-GB";
    u.rate = 0.95;
    u.pitch = 1.25;
    u.volume = 1;
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}
