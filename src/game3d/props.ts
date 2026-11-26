import * as THREE from "three";
import type { Kind } from "@/game/types";

function stripeTexture(a: string, b: string, n = 6): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = a;
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = b;
  const w = 256 / n;
  for (let i = -1; i < n + 1; i += 1) {
    g.beginPath();
    g.moveTo(i * w, 64);
    g.lineTo(i * w + w / 2, 64);
    g.lineTo(i * w + w, 0);
    g.lineTo(i * w + w / 2, 0);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function trainTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c8ced4";
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#2b6f8a";
  g.fillRect(0, 86, 512, 14);
  g.fillStyle = "#ff5c2a";
  g.fillRect(0, 100, 512, 6);
  for (let x = 12; x < 512; x += 64) {
    g.fillStyle = "#0f1820";
    g.fillRect(x, 22, 46, 46);
    g.fillStyle = "rgba(255,240,200,0.75)";
    g.fillRect(x + 3, 25, 40, 18);
  }
  // graffiti-ish tag
  g.strokeStyle = "#d6ff3c";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(140, 80);
  g.bezierCurveTo(170, 60, 200, 100, 240, 74);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function trainFront(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 192;
  const g = c.getContext("2d")!;
  g.fillStyle = "#d4d9de";
  g.fillRect(0, 0, 128, 192);
  g.fillStyle = "#0f1820";
  g.fillRect(14, 22, 100, 66);
  g.fillStyle = "#2b6f8a";
  g.fillRect(0, 130, 128, 18);
  g.fillStyle = "#ff5c2a";
  for (let i = 0; i < 6; i += 1) g.fillRect(i * 24, 160, 12, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export type Prop = { kind: Kind; obj: THREE.Object3D; len: number; ramp: boolean; lights?: THREE.Mesh[] };

export const ROOF = 3.25;
export const RAMP = 7;

export class PropFactory {
  private hazard = stripeTexture("#14161a", "#ffcf2a");
  private heat = stripeTexture("#f2f2f2", "#ff3c2a", 5);
  private trainSide = trainTexture();
  private trainNose = trainFront();
  private metal = new THREE.MeshStandardMaterial({ color: 0x4a525a, roughness: 0.45, metalness: 0.7 });
  private dark = new THREE.MeshStandardMaterial({ color: 0x1a1e22, roughness: 0.8 });
  readonly neonMat = new THREE.MeshBasicMaterial({ color: 0xd6ff3c, toneMapped: false });
  private headlight = new THREE.MeshBasicMaterial({ color: 0xfff6d0, toneMapped: false });
  private redlight = new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false });
  private pools = new Map<string, THREE.Object3D[]>();

  constructor(private parent: THREE.Object3D) {}

  take(kind: Kind, len = 0, ramp = false): Prop {
    const key = kind === "train" ? `train-${len}-${ramp ? 1 : 0}` : kind;
    const pool = this.pools.get(key) ?? [];
    this.pools.set(key, pool);
    const obj = pool.pop() ?? this.build(kind, len, ramp);
    obj.visible = true;
    if (!obj.parent) this.parent.add(obj);
    return { kind, obj, len, ramp, lights: obj.userData.lights as THREE.Mesh[] | undefined };
  }

  give(p: Prop): void {
    p.obj.visible = false;
    const key = p.kind === "train" ? `train-${p.len}-${p.ramp ? 1 : 0}` : p.kind;
    const pool = this.pools.get(key) ?? [];
    pool.push(p.obj);
    this.pools.set(key, pool);
  }

  private build(kind: Kind, len: number, ramp = false): THREE.Object3D {
    const g = new THREE.Group();
    if (kind === "crate") {
      // Low hurdle: jump it
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.42, 0.14), new THREE.MeshStandardMaterial({ map: this.heat, roughness: 0.6 }));
      board.position.y = 0.66;
      g.add(board);
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.5), this.metal);
        leg.position.set(s * 0.86, 0.45, 0);
        g.add(leg);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), this.redlight);
        lamp.position.set(s * 0.86, 0.95, 0);
        g.add(lamp);
      }
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.5), this.dark);
      foot.position.y = 0.04;
      g.add(foot);
    } else if (kind === "bar") {
      // Overhead beam: duck under it
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.3), new THREE.MeshStandardMaterial({ map: this.hazard, roughness: 0.5 }));
      beam.position.y = 1.55;
      g.add(beam);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.05, 0.32), this.neonMat);
      glow.position.y = 1.28;
      g.add(glow);
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.2), this.metal);
        post.position.set(s * 1.1, 0.9, 0);
        g.add(post);
      }
      for (const ax of [-0.55, 0, 0.55]) {
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 3), this.neonMat);
        arrow.rotation.z = Math.PI;
        arrow.position.set(ax, 1.55, 0.17);
        g.add(arrow);
      }
    } else if (kind === "wall") {
      // Full block: switch lanes
      const block = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.0, 0.9), new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.7 }));
      block.position.y = 1.5;
      g.add(block);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.6), new THREE.MeshStandardMaterial({ map: this.hazard, emissive: 0x332200, roughness: 0.5 }));
      face.position.set(0, 0.5, 0.46);
      g.add(face);
      const x1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.05), this.redlight);
      x1.rotation.z = 0.7;
      x1.position.set(0, 1.9, 0.47);
      const x2 = x1.clone();
      x2.rotation.z = -0.7;
      g.add(x1, x2);
    } else if (kind === "train") {
      const L = len;
      const sideMat = new THREE.MeshStandardMaterial({ map: this.trainSide.clone(), roughness: 0.4, metalness: 0.3 });
      (sideMat.map as THREE.Texture).repeat.set(L / 8, 1);
      (sideMat.map as THREE.Texture).needsUpdate = true;
      const noseMat = new THREE.MeshStandardMaterial({ map: this.trainNose, roughness: 0.4, metalness: 0.3 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x22272c, roughness: 0.9, metalness: 0.2 });
      // box faces: +x, -x, +y, -y, +z, -z
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 3.0, L), [sideMat, sideMat, roofMat, this.dark, noseMat, noseMat]);
      body.position.set(0, 1.75, -L / 2);
      g.add(body);
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.3, L - 0.4), this.dark);
      skirt.position.set(0, 0.15, -L / 2);
      g.add(skirt);
      const lights: THREE.Mesh[] = [];
      for (const s of [-1, 1]) {
        const hl = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), this.headlight);
        hl.position.set(s * 0.62, 0.75, 0.01);
        g.add(hl);
        lights.push(hl);
      }
      g.userData.lights = lights;
      if (ramp) {
        // Wedge in front of the train: run straight up onto the roof
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.lineTo(RAMP, 0);
        shape.lineTo(0, ROOF);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.9, bevelEnabled: false });
        geo.rotateY(-Math.PI / 2);
        geo.translate(0.95, 0, 0.02);
        const wedge = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x59626b, roughness: 0.55, metalness: 0.6 }));
        g.add(wedge);
        const slope = Math.atan2(ROOF, RAMP);
        const slopeLen = Math.hypot(ROOF, RAMP);
        for (const sx of [-0.9, 0.9]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, slopeLen), this.neonMat);
          rail.position.set(sx, ROOF / 2 + 0.04, RAMP / 2);
          rail.rotation.x = slope;
          g.add(rail);
        }
        for (let i = 1; i < 6; i += 1) {
          const f = i / 6;
          const step = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.12), this.dark);
          step.position.set(0, ROOF * (1 - f) + 0.03, RAMP * f);
          step.rotation.x = slope;
          g.add(step);
        }
      }
    } else if (kind === "shield") {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), new THREE.MeshBasicMaterial({ color: 0x7fe6ff, wireframe: true, toneMapped: false }));
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: 0xdff8ff, toneMapped: false }));
      g.add(m, core);
      g.userData.spin = m;
    } else if (kind === "magnet") {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 8, 20, Math.PI), new THREE.MeshBasicMaterial({ color: 0xff3c3c, toneMapped: false }));
      m.rotation.z = Math.PI;
      for (const s of [-1, 1]) {
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.2), new THREE.MeshBasicMaterial({ color: 0xe8eef2, toneMapped: false }));
        tip.position.set(s * 0.3, 0.06, 0);
        m.add(tip);
      }
      g.add(m);
      g.userData.spin = m;
    } else if (kind === "surge") {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), new THREE.MeshBasicMaterial({ color: 0xff8a2a, toneMapped: false }));
      g.add(m);
      g.userData.spin = m;
    } else if (kind === "jets") {
      const m = new THREE.Group();
      for (const s of [-1, 1]) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 10), new THREE.MeshBasicMaterial({ color: 0xd6ff3c, toneMapped: false }));
        tank.position.x = s * 0.14;
        m.add(tank);
      }
      g.add(m);
      g.userData.spin = m;
    }
    if (kind === "shield" || kind === "magnet" || kind === "surge" || kind === "jets") {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.62, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, toneMapped: false }));
      g.add(ring);
      g.userData.ring = ring;
    }
    return g;
  }
}

/** Instanced coins — up to `max` on screen. */
export class Coins {
  readonly mesh: THREE.InstancedMesh;
  private tmp = new THREE.Object3D();
  constructor(parent: THREE.Object3D, readonly max: number) {
    const geo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 20);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc83a, emissive: 0xff9a00, emissiveIntensity: 0.55, metalness: 0.9, roughness: 0.25 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    parent.add(this.mesh);
  }
  draw(list: { x: number; y: number; z: number; active: boolean; pull: number }[], spin: number): void {
    let n = 0;
    for (const c of list) {
      if (!c.active || n >= this.max) continue;
      this.tmp.position.set(c.x, c.y, c.z);
      this.tmp.rotation.set(0, spin + c.z * 0.15, 0);
      const s = 1 - c.pull * 0.5;
      this.tmp.scale.set(s, s, s);
      this.tmp.updateMatrix();
      this.mesh.setMatrixAt(n, this.tmp.matrix);
      n += 1;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Cheap pooled particle sprites. */
export class Sparks {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private i = 0;
  constructor(parent: THREE.Object3D, private n = 400) {
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    this.points.frustumCulled = false;
    parent.add(this.points);
    for (let k = 0; k < n; k += 1) this.pos[k * 3 + 1] = -100;
  }
  burst(x: number, y: number, z: number, color: THREE.Color, count: number, speed: number, up = 2): void {
    for (let k = 0; k < count; k += 1) {
      const i = this.i;
      this.i = (this.i + 1) % this.n;
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI - Math.PI / 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.pos.set([x, y, z], i * 3);
      this.vel.set([Math.cos(a) * Math.cos(e) * v, Math.abs(Math.sin(e)) * v + up, Math.sin(a) * Math.cos(e) * v], i * 3);
      this.col.set([color.r, color.g, color.b], i * 3);
      this.life[i] = 0.5 + Math.random() * 0.4;
    }
  }
  update(dt: number, dz: number): void {
    for (let i = 0; i < this.n; i += 1) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      const j = i * 3;
      this.vel[j + 1]! -= 9 * dt;
      this.pos[j]! += this.vel[j]! * dt;
      this.pos[j + 1]! += this.vel[j + 1]! * dt;
      this.pos[j + 2]! += this.vel[j + 2]! * dt + dz;
      const f = Math.max(0, this.life[i]! * 1.6);
      this.col[j]! *= 0.97;
      this.col[j + 1]! *= 0.97;
      this.col[j + 2]! *= 0.97;
      if (this.life[i]! <= 0 || f <= 0) this.pos[j + 1] = -100;
    }
    (this.points.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
  }
}
