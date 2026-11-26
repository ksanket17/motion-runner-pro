import * as THREE from "three";

export type RunnerPose = {
  phase: number; // run cycle radians
  air: number; // 0 ground … 1 airborne
  vy: number; // vertical velocity (for tuck)
  duck: number; // 0 … 1 slide blend
  lean: number; // -1 … 1 lateral velocity
  crash: number; // 0 … 1
  stumble: number; // 0 … 1
  jets: number; // 0 … 1
  time: number;
  speed?: number;
  mode?: "run" | "idle" | "dance";
};

/** Anything that can be the player character. */
export interface Hero {
  readonly root: THREE.Group;
  animate(p: RunnerPose, dt: number): void;
  setSkin(suit: number, accent: number): void;
  setShield(on: boolean, t: number): void;
  setShadow(height: number, ground?: number): void;
  react?(expr: "Surprised" | "Sad" | "Angry", secs?: number): void;
}

type Limb = { root: THREE.Group; mid: THREE.Group };

export class Runner implements Hero {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private hips = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private armL: Limb;
  private armR: Limb;
  private legL: Limb;
  private legR: Limb;
  private suit: THREE.MeshStandardMaterial;
  private skin: THREE.MeshStandardMaterial;
  private accent: THREE.MeshStandardMaterial;
  private glow: THREE.MeshBasicMaterial;
  private jetpack: THREE.Group;
  private flames: THREE.Mesh[] = [];
  private shieldMesh: THREE.Mesh;
  private shadow: THREE.Mesh;

  constructor() {
    this.suit = new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.5, metalness: 0.2, emissive: 0x0c1218 });
    this.skin = new THREE.MeshStandardMaterial({ color: 0xc89070, roughness: 0.7 });
    this.accent = new THREE.MeshStandardMaterial({ color: 0xd6ff3c, emissive: 0xd6ff3c, emissiveIntensity: 0.9, roughness: 0.4 });
    this.glow = new THREE.MeshBasicMaterial({ color: 0xd6ff3c, toneMapped: false });

    this.root.add(this.body);
    this.body.add(this.hips);
    this.hips.position.y = 0.98;

    // pelvis
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.22), this.suit);
    this.hips.add(pelvis);

    // torso
    this.hips.add(this.torso);
    this.torso.position.y = 0.08;
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.32, 4, 10), this.suit);
    chest.scale.set(1.12, 1, 0.72);
    chest.position.y = 0.3;
    this.torso.add(chest);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.02), this.glow);
    stripe.position.set(0, 0.32, 0.155);
    this.torso.add(stripe);
    // back details — the camera mostly sees the runner from behind
    const backStripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.02), this.glow);
    for (const sx of [-0.1, 0.1]) {
      const b = backStripe.clone();
      b.position.set(sx, 0.32, -0.152);
      this.torso.add(b);
    }
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.1), this.accent);
    pack.position.set(0, 0.36, -0.17);
    this.torso.add(pack);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.27), this.accent);
    belt.position.y = 0.04;
    this.torso.add(belt);

    // jetpack (shown with power-up)
    this.jetpack = new THREE.Group();
    const tankGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.42, 10);
    for (const s of [-1, 1]) {
      const tank = new THREE.Mesh(tankGeo, new THREE.MeshStandardMaterial({ color: 0x8a96a0, metalness: 0.8, roughness: 0.3 }));
      tank.position.set(s * 0.1, 0.32, -0.2);
      this.jetpack.add(tank);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0xffb040, toneMapped: false, transparent: true, opacity: 0.9 }));
      flame.rotation.x = Math.PI;
      flame.position.set(s * 0.1, -0.12, -0.2);
      this.jetpack.add(flame);
      this.flames.push(flame);
    }
    this.jetpack.visible = false;
    this.torso.add(this.jetpack);

    // head
    this.torso.add(this.head);
    this.head.position.y = 0.66;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), this.skin);
    neck.position.y = -0.08;
    this.head.add(neck);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), this.skin);
    skull.position.y = 0.08;
    skull.scale.set(0.95, 1.05, 1);
    this.head.add(skull);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), this.suit);
    hood.position.y = 0.09;
    hood.rotation.x = -0.25;
    this.head.add(hood);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.06), this.glow);
    visor.position.set(0, 0.1, 0.13);
    this.head.add(visor);

    // limbs
    this.armL = this.limb(0.24, 0.24, 0.055, true);
    this.armR = this.limb(0.24, 0.24, 0.055, true);
    this.armL.root.position.set(-0.25, 0.5, 0);
    this.armR.root.position.set(0.25, 0.5, 0);
    this.torso.add(this.armL.root, this.armR.root);
    this.legL = this.limb(0.42, 0.42, 0.075, false);
    this.legR = this.limb(0.42, 0.42, 0.075, false);
    this.legL.root.position.set(-0.11, -0.05, 0);
    this.legR.root.position.set(0.11, -0.05, 0);
    this.hips.add(this.legL.root, this.legR.root);

    // shield bubble
    this.shieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 2),
      new THREE.MeshBasicMaterial({ color: 0x7fe6ff, transparent: true, opacity: 0.18, wireframe: true, toneMapped: false }),
    );
    this.shieldMesh.position.y = 1;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    // blob shadow
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, "rgba(0,0,0,0.65)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 1.3),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.root.add(this.shadow);

    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = false;
    });
  }

  private limb(upper: number, lower: number, r: number, arm: boolean): Limb {
    const root = new THREE.Group();
    const up = new THREE.Mesh(new THREE.CapsuleGeometry(r, upper - r * 2, 3, 8), this.suit);
    up.position.y = -upper / 2;
    root.add(up);
    const mid = new THREE.Group();
    mid.position.y = -upper;
    root.add(mid);
    const low = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.88, lower - r * 2, 3, 8), arm ? this.suit : this.suit);
    low.position.y = -lower / 2;
    mid.add(low);
    if (arm) {
      const hand = new THREE.Mesh(new THREE.SphereGeometry(r * 1.1, 8, 6), this.skin);
      hand.position.y = -lower;
      mid.add(hand);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.04, 8), this.accent);
      cuff.position.y = -lower + 0.06;
      mid.add(cuff);
    } else {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.3), this.suit);
      shoe.position.set(0, -lower - 0.02, 0.06);
      mid.add(shoe);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.03, 0.31), this.glow);
      sole.position.set(0, -lower - 0.07, 0.06);
      mid.add(sole);
    }
    return { root, mid };
  }

  setSkin(suit: number, accent: number): void {
    this.suit.color.setHex(suit);
    this.accent.color.setHex(accent);
    this.accent.emissive.setHex(accent);
    this.glow.color.setHex(accent);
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
    this.shadow.position.y = ground + 0.02 - this.root.position.y;
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = s;
  }

  animate(p: RunnerPose, _dt = 0): void {
    const run = 1 - p.air;
    const s = Math.sin(p.phase);
    const c = Math.cos(p.phase);
    const slide = p.duck;

    // Run cycle
    const thighSwing = 0.95 * run;
    let lThigh = s * thighSwing;
    let rThigh = -s * thighSwing;
    let lKnee = Math.max(0, -Math.sin(p.phase - 0.9)) * 1.5 * run + 0.15;
    let rKnee = Math.max(0, Math.sin(p.phase - 0.9)) * 1.5 * run + 0.15;
    let lArm = -s * 0.85 * run;
    let rArm = s * 0.85 * run;
    let elbow = -1.2;
    let torsoPitch = 0.22 * run;
    let hipY = 0.98 + Math.abs(c) * 0.06 * run;

    // Air: tuck going up, extend going down
    if (p.air > 0) {
      const tuck = Math.max(0, Math.min(1, p.vy / 8));
      const a = p.air;
      lThigh = lerp(lThigh, -1.1 * (0.4 + tuck * 0.6), a);
      rThigh = lerp(rThigh, -0.4 - tuck * 0.5, a);
      lKnee = lerp(lKnee, 1.6, a);
      rKnee = lerp(rKnee, 0.8 + tuck * 0.6, a);
      lArm = lerp(lArm, -2.3, a);
      rArm = lerp(rArm, -2.0, a);
      elbow = lerp(elbow, -0.5, a);
      torsoPitch = lerp(torsoPitch, 0.1, a);
    }

    // Jets: superhero pose
    if (p.jets > 0) {
      const j = p.jets;
      lThigh = lerp(lThigh, 0.15 + Math.sin(p.time * 4) * 0.08, j);
      rThigh = lerp(rThigh, -0.1, j);
      lKnee = lerp(lKnee, 0.4, j);
      rKnee = lerp(rKnee, 0.2, j);
      lArm = lerp(lArm, 0.4, j);
      rArm = lerp(rArm, 0.4, j);
      elbow = lerp(elbow, -0.6, j);
      torsoPitch = lerp(torsoPitch, 0.55, j);
    }

    // Slide: lean back, legs forward
    if (slide > 0) {
      lThigh = lerp(lThigh, -1.45, slide);
      rThigh = lerp(rThigh, -1.15, slide);
      lKnee = lerp(lKnee, 0.15, slide);
      rKnee = lerp(rKnee, 0.9, slide);
      lArm = lerp(lArm, 0.7, slide);
      rArm = lerp(rArm, -0.3, slide);
      elbow = lerp(elbow, -0.4, slide);
      torsoPitch = lerp(torsoPitch, -1.05, slide);
      hipY = lerp(hipY, 0.42, slide);
    }

    // Stumble wobble
    if (p.stumble > 0) {
      torsoPitch += Math.sin(p.time * 22) * 0.25 * p.stumble;
      lArm -= p.stumble * 1.4;
      rArm -= p.stumble * 1.8;
    }

    this.legL.root.rotation.x = -lThigh;
    this.legR.root.rotation.x = -rThigh;
    this.legL.mid.rotation.x = lKnee;
    this.legR.mid.rotation.x = rKnee;
    this.armL.root.rotation.x = -lArm;
    this.armR.root.rotation.x = -rArm;
    this.armL.root.rotation.z = -0.12;
    this.armR.root.rotation.z = 0.12;
    this.armL.mid.rotation.x = elbow;
    this.armR.mid.rotation.x = elbow;
    this.torso.rotation.x = torsoPitch;
    this.torso.rotation.y = s * 0.18 * run;
    this.hips.rotation.y = -s * 0.12 * run;
    this.hips.position.y = hipY;
    this.head.rotation.x = -torsoPitch * 0.6;

    // Body lean into lane changes
    this.body.rotation.z = -p.lean * 0.32;
    this.body.rotation.y = -p.lean * 0.25;

    // Crash: tumble back
    this.body.rotation.x = -p.crash * 1.45;
    this.body.position.y = p.crash * 0.15;

    // jets
    this.jetpack.visible = p.jets > 0.01;
    for (const f of this.flames) {
      f.scale.set(1, 0.7 + Math.random() * 0.6, 1);
    }
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
