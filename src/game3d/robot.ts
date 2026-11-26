import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { RunnerPose } from "@/game3d/runner";

/**
 * Animated hero: "RobotExpressive" by Tomás Laulhé (Quaternius), CC0.
 * A small state machine cross-fades between authored clips; slide, lean and
 * jets are layered procedurally on top.
 */

type State = "idle" | "run" | "jump" | "slide" | "death" | "dance" | "wave" | "fly";

const TARGET_HEIGHT = 1.85;

export class RobotRunner {
  readonly root = new THREE.Group();
  private tilt = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<State, THREE.AnimationAction>();
  private state: State | null = null;
  private main: THREE.MeshStandardMaterial[] = [];
  private grey: THREE.MeshStandardMaterial[] = [];
  private face: THREE.Mesh | null = null;
  private shieldMesh: THREE.Mesh;
  private shadow: THREE.Mesh;
  private trail: THREE.Mesh;
  private trailMat: THREE.MeshBasicMaterial;
  private wasAir = false;
  private exprT = 0;
  private expr: "Surprised" | "Sad" | "Angry" | null = null;

  constructor() {
    this.root.add(this.tilt);
    this.shieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.2, 2),
      new THREE.MeshBasicMaterial({ color: 0x7fe6ff, transparent: true, opacity: 0.18, wireframe: true, toneMapped: false }),
    );
    this.shieldMesh.position.y = 1;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, "rgba(0,0,0,0.7)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 1.4),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.root.add(this.shadow);

    // speed ribbon behind the feet
    this.trailMat = new THREE.MeshBasicMaterial({ color: 0xd6ff3c, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const tg = new THREE.PlaneGeometry(0.5, 3.2);
    tg.translate(0, -1.6, 0);
    tg.rotateX(-Math.PI / 2);
    this.trail = new THREE.Mesh(tg, this.trailMat);
    this.trail.position.set(0, 0.06, -0.2);
    this.root.add(this.trail);
  }

  async load(url: string): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(url);
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y || 1;
    const s = TARGET_HEIGHT / h;
    model.scale.setScalar(s);
    model.position.y = -box.min.y * s;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const cloned = mats.map((mat) => {
        const cm = (mat as THREE.MeshStandardMaterial).clone();
        if (cm.name === "Main") this.main.push(cm);
        if (cm.name === "Grey") this.grey.push(cm);
        cm.roughness = 0.45;
        cm.metalness = 0.25;
        return cm;
      });
      m.material = Array.isArray(m.material) ? cloned : cloned[0]!;
      if (m.morphTargetDictionary && "Sad" in m.morphTargetDictionary) this.face = m;
    });
    this.tilt.add(model);
    this.model = model;
    this.mixer = new THREE.AnimationMixer(model);
    const clip = (n: string) => gltf.animations.find((a) => a.name === n);
    const add = (state: State, name: string, once = false) => {
      const c = clip(name);
      if (!c) return;
      const a = this.mixer!.clipAction(c);
      if (once) {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      this.actions.set(state, a);
    };
    add("idle", "Idle");
    add("run", "Running");
    add("jump", "Jump", true);
    add("slide", "Sitting", true);
    add("death", "Death", true);
    add("dance", "Dance");
    add("wave", "Wave");
    add("fly", "Jump", true);
    this.go("idle", 0);
  }

  get ready(): boolean {
    return this.model !== null;
  }

  private go(next: State, fade = 0.15, from = 0): void {
    if (this.state === next) return;
    const a = this.actions.get(next);
    if (!a) return;
    const prev = this.state ? this.actions.get(this.state) : null;
    a.reset();
    a.time = from;
    a.setEffectiveWeight(1);
    a.play();
    if (prev && fade > 0) prev.crossFadeTo(a, fade, false);
    else if (prev) prev.stop();
    this.state = next;
  }

  setSkin(suit: number, accent: number): void {
    // body in the outfit colour, limbs/joints glow in the accent
    for (const m of this.main) {
      m.color.setHex(suit).lerp(new THREE.Color(0xffffff), 0.2);
      m.emissive.setHex(0x000000);
    }
    for (const m of this.grey) {
      m.color.setHex(accent);
      m.emissive.setHex(accent);
      m.emissiveIntensity = 0.35;
    }
    this.trailMat.color.setHex(accent);
  }

  setShield(on: boolean, t: number): void {
    this.shieldMesh.visible = on;
    if (on) {
      this.shieldMesh.rotation.y = t * 0.8;
      this.shieldMesh.rotation.x = t * 0.3;
      (this.shieldMesh.material as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(t * 6) * 0.05;
    }
  }

  setShadow(height: number, ground = 0): void {
    const s = Math.max(0.35, 1 - (height - ground) * 0.12);
    this.shadow.scale.setScalar(s);
    this.shadow.position.y = ground - this.root.position.y + 0.03;
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = s;
  }

  react(expr: "Surprised" | "Sad" | "Angry", secs = 0.8): void {
    this.expr = expr;
    this.exprT = secs;
  }

  animate(p: RunnerPose, dt: number): void {
    if (!this.mixer) return;
    const mode = p.mode ?? "run";
    let next: State;
    if (p.crash > 0) next = "death";
    else if (mode === "dance") next = "dance";
    else if (mode === "idle") next = "idle";
    else if (p.jets > 0.5) next = "fly";
    else if (p.duck > 0.4) next = "slide";
    else if (p.air > 0.5) next = "jump";
    else next = "run";

    const enteringAir = p.air > 0.5 && !this.wasAir;
    this.wasAir = p.air > 0.5;
    if (next === "jump" && enteringAir && this.state === "jump") {
      // re-jump (buffered) — restart the clip past its wind-up
      const a = this.actions.get("jump");
      if (a) a.time = 0.3;
    }
    // Skip the authored wind-up so the jump reads instantly
    this.go(next, next === "death" ? 0.08 : next === "slide" ? 0.08 : 0.14, next === "jump" ? 0.3 : next === "slide" ? 0.6 : next === "fly" ? 0.55 : 0);

    const run = this.actions.get("run");
    if (run) run.timeScale = Math.max(0.9, Math.min(1.8, (p.speed ?? 14) / 13));
    const jump = this.actions.get("jump");
    if (jump) jump.timeScale = 1.35;
    const fly = this.actions.get("fly");
    if (fly && this.state === "fly" && fly.time > 0.7) fly.paused = true;

    this.mixer.update(dt);

    // Procedural layers
    const slide = p.duck;
    this.tilt.rotation.x = -slide * 0.55 + (this.state === "fly" ? 0.5 * p.jets : 0);
    this.tilt.position.y = -slide * 0.25;
    this.tilt.position.z = slide * 0.15;
    this.tilt.rotation.z = -p.lean * 0.3;
    this.tilt.rotation.y = -p.lean * 0.2;
    if (p.stumble > 0) this.tilt.rotation.x += Math.sin(p.time * 24) * 0.18 * p.stumble;

    // trail glows with speed
    const sp = Math.max(0, ((p.speed ?? 12) - 15) / 12);
    this.trailMat.opacity = mode === "run" && p.crash === 0 ? Math.min(0.55, sp * 0.6 + p.jets * 0.5) : 0;

    // face
    if (this.face?.morphTargetInfluences && this.face.morphTargetDictionary) {
      this.exprT = Math.max(0, this.exprT - dt);
      const d = this.face.morphTargetDictionary;
      for (const k of ["Surprised", "Sad", "Angry"]) {
        const i = d[k];
        if (i === undefined) continue;
        const target = (this.expr === k && this.exprT > 0) || (k === "Sad" && p.crash > 0) ? 1 : 0;
        this.face.morphTargetInfluences[i]! += (target - this.face.morphTargetInfluences[i]!) * Math.min(1, dt * 10);
      }
    }
  }
}
