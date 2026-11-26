import * as THREE from "three";

export type Palette = {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fog: THREE.Color;
  window: THREE.Color;
  neon: THREE.Color;
  neon2: THREE.Color;
  ground: THREE.Color;
  rail: THREE.Color;
};

const P = (skyTop: number, skyHorizon: number, fog: number, window: number, neon: number, neon2: number, ground: number, rail: number): Palette => ({
  skyTop: new THREE.Color(skyTop),
  skyHorizon: new THREE.Color(skyHorizon),
  fog: new THREE.Color(fog),
  window: new THREE.Color(window),
  neon: new THREE.Color(neon),
  neon2: new THREE.Color(neon2),
  ground: new THREE.Color(ground),
  rail: new THREE.Color(rail),
});

/** Districts the run passes through, in order. */
export const DISTRICTS: { name: string; pal: Palette }[] = [
  { name: "Volt Yards", pal: P(0x050913, 0x16402f, 0x0e2a22, 0xd6ff3c, 0xd6ff3c, 0xff5c2a, 0x10181a, 0x9fb59a) },
  { name: "Ember Row", pal: P(0x120507, 0x5a1e12, 0x3a160f, 0xffb85a, 0xff5c2a, 0xffd23c, 0x1a1210, 0xc7a08a) },
  { name: "Glass Harbour", pal: P(0x030816, 0x123a5c, 0x0c2440, 0xa0ecff, 0x6fdcff, 0xb48cff, 0x0d1520, 0x9ab8d0) },
  { name: "Night Bloom", pal: P(0x0a0412, 0x3c1450, 0x22102e, 0xff9ad8, 0xff4fa3, 0x4fffd8, 0x140e1a, 0xc0a0c8) },
];

export function lerpPalette(out: Palette, a: Palette, b: Palette, f: number): Palette {
  out.skyTop.copy(a.skyTop).lerp(b.skyTop, f);
  out.skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, f);
  out.fog.copy(a.fog).lerp(b.fog, f);
  out.window.copy(a.window).lerp(b.window, f);
  out.neon.copy(a.neon).lerp(b.neon, f);
  out.neon2.copy(a.neon2).lerp(b.neon2, f);
  out.ground.copy(a.ground).lerp(b.ground, f);
  out.rail.copy(a.rail).lerp(b.rail, f);
  return out;
}

export function clonePalette(p: Palette): Palette {
  return {
    skyTop: p.skyTop.clone(),
    skyHorizon: p.skyHorizon.clone(),
    fog: p.fog.clone(),
    window: p.window.clone(),
    neon: p.neon.clone(),
    neon2: p.neon2.clone(),
    ground: p.ground.clone(),
    rail: p.rail.clone(),
  };
}

export const LANE_W = 2.3;
export const LANES = [-LANE_W, 0, LANE_W];
const TRACK_LEN = 260;
const TILE = 8; // metres per texture repeat
const SPAN = 300; // building recycle span

function trackTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#3a3f44";
  g.fillRect(0, 0, 512, 512);
  // gravel noise
  for (let i = 0; i < 5000; i += 1) {
    const v = 40 + Math.random() * 50;
    g.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const laneW = 512 / 3;
  for (let l = 0; l < 3; l += 1) {
    const cx = laneW * l + laneW / 2;
    // sleepers
    for (let y = 0; y < 512; y += 64) {
      g.fillStyle = "#4a3a2e";
      g.fillRect(cx - 62, y + 18, 124, 22);
      g.fillStyle = "rgba(0,0,0,0.35)";
      g.fillRect(cx - 62, y + 38, 124, 4);
    }
    // rails
    for (const off of [-40, 40]) {
      g.fillStyle = "#1c1f22";
      g.fillRect(cx + off - 6, 0, 12, 512);
      g.fillStyle = "#c9d2d6";
      g.fillRect(cx + off - 3, 0, 6, 512);
    }
  }
  // lane dividers
  g.fillStyle = "rgba(255,255,255,0.08)";
  g.fillRect(laneW - 3, 0, 6, 512);
  g.fillRect(laneW * 2 - 3, 0, 6, 512);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function walkTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#24282c";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#16191c";
  g.lineWidth = 3;
  for (let i = 0; i <= 128; i += 32) {
    g.beginPath();
    g.moveTo(0, i);
    g.lineTo(128, i);
    g.moveTo(i, 0);
    g.lineTo(i, 128);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const BUILDING_VERT = /* glsl */ `
  attribute float aSeed;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vSeed;
  varying vec3 vLocal;
  #include <fog_pars_vertex>
  void main() {
    vSeed = aSeed;
    vLocal = position;
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix * instanceMatrix) * normal);
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const BUILDING_FRAG = /* glsl */ `
  uniform vec3 uWindow;
  uniform vec3 uBase;
  uniform vec3 uNeon;
  uniform float uScroll;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vSeed;
  varying vec3 vLocal;
  #include <fog_pars_fragment>
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 n = normalize(vNormalW);
    float side = abs(n.x) > 0.5 ? 1.0 : 0.0;
    float top = n.y > 0.5 ? 1.0 : 0.0;
    // facade coords in metres
    vec2 f = side > 0.5 ? vec2(vWorld.z + uScroll, vWorld.y) : vec2(vWorld.x, vWorld.y);
    vec2 cell = floor(f / vec2(1.6, 1.9));
    vec2 inCell = fract(f / vec2(1.6, 1.9));
    float win = step(0.18, inCell.x) * step(inCell.x, 0.82) * step(0.25, inCell.y) * step(inCell.y, 0.8);
    float lit = step(0.68, hash(cell + vSeed * 17.0));
    // per-building window tint: district colour, warm white or cool white
    float tintPick = fract(vSeed * 13.7);
    vec3 tint = tintPick < 0.45 ? uWindow : (tintPick < 0.8 ? vec3(1.0, 0.82, 0.55) : vec3(0.65, 0.85, 1.0));
    float flick = 0.75 + 0.25 * hash(cell * 3.1 + vSeed);
    vec3 col = uBase * (0.55 + 0.45 * clamp(vWorld.y / 40.0, 0.0, 1.0));
    col *= 0.6 + 0.4 * abs(n.x) + 0.2 * top;
    col += tint * win * lit * flick * 0.45 * (1.0 - top);
    // roof edge neon
    float edge = smoothstep(0.985, 1.0, vLocal.y + 0.5) * step(0.66, fract(vSeed * 7.3));
    col += uNeon * edge * 1.1;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  varying vec3 vDir;
  void main() {
    float h = clamp(normalize(vDir).y, -0.2, 1.0);
    vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;
const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;

type Bld = { x: number; z: number; w: number; d: number; h: number; seed: number };

export class World {
  readonly group = new THREE.Group();
  private trackTex = trackTexture();
  private walkTex = walkTexture();
  private skyMat: THREE.ShaderMaterial;
  private bldMat: THREE.ShaderMaterial;
  private blds: Bld[] = [];
  private bldMesh: THREE.InstancedMesh;
  private lampPoles: THREE.InstancedMesh;
  private lampBulbs: THREE.InstancedMesh;
  private gantries: THREE.InstancedMesh;
  private gantryLights: THREE.InstancedMesh;
  private signs: THREE.InstancedMesh;
  private signMat: THREE.MeshBasicMaterial;
  private bulbMat: THREE.MeshBasicMaterial;
  private gantryLightMat: THREE.MeshBasicMaterial;
  private trackMat: THREE.MeshStandardMaterial;
  private walkMat: THREE.MeshStandardMaterial;
  private stars: THREE.Points;
  private moon: THREE.Mesh;
  private lampZ: number[] = [];
  private gantryZ: number[] = [];
  private signData: { side: number; z: number; y: number; h: number; c: number }[] = [];
  private tmp = new THREE.Object3D();
  private scroll = 0;
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly rim: THREE.DirectionalLight;

  constructor(private scene: THREE.Scene, count: number) {
    // Sky
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() } },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), this.skyMat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.group.add(sky);

    const starGeo = new THREE.BufferGeometry();
    const pts: number[] = [];
    for (let i = 0; i < 400; i += 1) {
      const a = Math.random() * Math.PI - Math.PI / 2 + Math.PI;
      const e = 0.15 + Math.random() * 1.2;
      pts.push(Math.sin(a) * 420 * Math.cos(e), Math.sin(e) * 420, Math.cos(a) * 420 * Math.cos(e) - 60);
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 }));
    this.group.add(this.stars);

    this.moon = new THREE.Mesh(new THREE.CircleGeometry(16, 32), new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false }));
    this.moon.position.set(-90, 120, -380);
    this.group.add(this.moon);

    // Lights
    this.hemi = new THREE.HemisphereLight(0x8fb0ff, 0x1a1410, 1.1);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 1.6);
    this.sun.position.set(-6, 14, 8);
    this.rim = new THREE.DirectionalLight(0xd6ff3c, 2.2);
    this.rim.position.set(0, 5, -12);
    this.group.add(this.hemi, this.sun, this.rim);

    // Track
    this.trackMat = new THREE.MeshStandardMaterial({ map: this.trackTex, roughness: 0.9, metalness: 0.1 });
    this.trackTex.repeat.set(1, TRACK_LEN / TILE);
    const track = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W * 3, TRACK_LEN), this.trackMat);
    track.rotation.x = -Math.PI / 2;
    track.position.set(0, 0, -TRACK_LEN / 2 + 20);
    this.group.add(track);

    this.walkMat = new THREE.MeshStandardMaterial({ map: this.walkTex, roughness: 0.95 });
    this.walkTex.repeat.set(2, TRACK_LEN / 4);
    for (const side of [-1, 1]) {
      const walk = new THREE.Mesh(new THREE.PlaneGeometry(8, TRACK_LEN), this.walkMat);
      walk.rotation.x = -Math.PI / 2;
      walk.position.set(side * (LANE_W * 1.5 + 4), 0.25, -TRACK_LEN / 2 + 20);
      this.group.add(walk);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, TRACK_LEN), new THREE.MeshStandardMaterial({ color: 0x41484e, roughness: 0.8 }));
      curb.position.set(side * (LANE_W * 1.5 + 0.15), 0.25, -TRACK_LEN / 2 + 20);
      this.group.add(curb);
    }

    // Buildings
    this.bldMat = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsLib.fog,
        uWindow: { value: new THREE.Color() },
        uBase: { value: new THREE.Color(0x10161c) },
        uNeon: { value: new THREE.Color() },
        uScroll: { value: 0 },
      },
      vertexShader: BUILDING_VERT,
      fragmentShader: BUILDING_FRAG,
      fog: true,
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    for (let i = 0; i < count; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      this.blds.push(this.randomBuilding(side, -((i >> 1) * (SPAN / (count / 2))) + 10));
    }
    const seeds = new Float32Array(count);
    this.blds.forEach((b, i) => (seeds[i] = b.seed));
    box.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
    this.bldMesh = new THREE.InstancedMesh(box, this.bldMat, count);
    this.bldMesh.frustumCulled = false;
    this.group.add(this.bldMesh);

    // Neon signs
    this.signMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const signGeo = new THREE.BoxGeometry(0.25, 1, 1.4);
    this.signs = new THREE.InstancedMesh(signGeo, this.signMat, 16);
    this.signs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(16 * 3), 3);
    for (let i = 0; i < 16; i += 1) {
      this.signData.push({ side: i % 2 ? 1 : -1, z: -i * 19 - 8, y: 4 + Math.random() * 6, h: 2 + Math.random() * 4, c: Math.random() });
    }
    this.signs.frustumCulled = false;
    this.group.add(this.signs);

    // Lamps
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 5.2, 6);
    poleGeo.translate(0, 2.6, 0);
    this.lampPoles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x30363c, roughness: 0.6, metalness: 0.5 }), 24);
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: false });
    this.lampBulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.12, 0.3), this.bulbMat, 24);
    for (let i = 0; i < 12; i += 1) this.lampZ.push(-i * 18);
    this.lampPoles.frustumCulled = false;
    this.lampBulbs.frustumCulled = false;
    this.group.add(this.lampPoles, this.lampBulbs);

    // Overhead gantries (sense of speed)
    const g = new THREE.BoxGeometry(LANE_W * 3 + 1.6, 0.28, 0.28);
    g.translate(0, 6.2, 0);
    const legL = new THREE.BoxGeometry(0.28, 6.2, 0.28);
    legL.translate(-(LANE_W * 1.5 + 0.8), 3.1, 0);
    const legR = legL.clone();
    legR.translate(2 * (LANE_W * 1.5 + 0.8), 0, 0);
    const merged = mergeBoxes([g, legL, legR]);
    this.gantries = new THREE.InstancedMesh(merged, new THREE.MeshStandardMaterial({ color: 0x2a3036, roughness: 0.5, metalness: 0.6 }), 6);
    this.gantryLightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const strip = new THREE.BoxGeometry(LANE_W * 3, 0.08, 0.1);
    strip.translate(0, 6.0, 0.15);
    this.gantryLights = new THREE.InstancedMesh(strip, this.gantryLightMat, 6);
    for (let i = 0; i < 6; i += 1) this.gantryZ.push(-i * 48 - 30);
    this.gantries.frustumCulled = false;
    this.gantryLights.frustumCulled = false;
    this.group.add(this.gantries, this.gantryLights);

    scene.add(this.group);
    this.layout();
  }

  private randomBuilding(side: number, z: number): Bld {
    const w = 5 + Math.random() * 9;
    const tall = Math.random();
    return {
      x: side * (LANE_W * 1.5 + 8.5 + w / 2 + Math.random() * 6),
      z,
      w,
      d: 6 + Math.random() * 10,
      h: tall > 0.85 ? 38 + Math.random() * 40 : 9 + Math.random() * 26,
      seed: Math.random(),
    };
  }

  private layout(): void {
    const t = this.tmp;
    this.blds.forEach((b, i) => {
      t.position.set(b.x, 0, b.z);
      t.scale.set(b.w, b.h, b.d);
      t.rotation.set(0, 0, 0);
      t.updateMatrix();
      this.bldMesh.setMatrixAt(i, t.matrix);
    });
    this.bldMesh.instanceMatrix.needsUpdate = true;
  }

  update(dz: number, pal: Palette, time: number): void {
    this.scroll += dz;
    this.trackTex.offset.y = (this.trackTex.offset.y + dz / TILE) % 1;
    this.walkTex.offset.y = (this.walkTex.offset.y + dz / 4) % 1;

    const seedAttr = this.bldMesh.geometry.getAttribute("aSeed") as THREE.InstancedBufferAttribute;
    let seedDirty = false;
    for (const b of this.blds) {
      b.z += dz;
      if (b.z - b.d / 2 > 30) {
        const nb = this.randomBuilding(Math.sign(b.x), b.z - SPAN);
        Object.assign(b, nb);
        seedDirty = true;
      }
    }
    if (seedDirty) {
      this.blds.forEach((b, i) => (seedAttr.array[i] = b.seed));
      seedAttr.needsUpdate = true;
    }
    this.layout();

    const t = this.tmp;
    t.rotation.set(0, 0, 0);
    t.scale.set(1, 1, 1);
    for (let i = 0; i < this.lampZ.length; i += 1) {
      let z = this.lampZ[i]! + dz;
      if (z > 20) z -= this.lampZ.length * 18;
      this.lampZ[i] = z;
      for (const side of [0, 1]) {
        const x = (side ? 1 : -1) * (LANE_W * 1.5 + 1.2);
        t.position.set(x, 0, z);
        t.updateMatrix();
        this.lampPoles.setMatrixAt(i * 2 + side, t.matrix);
        t.position.set(x - (side ? 0.4 : -0.4), 5.2, z);
        t.updateMatrix();
        this.lampBulbs.setMatrixAt(i * 2 + side, t.matrix);
      }
    }
    this.lampPoles.instanceMatrix.needsUpdate = true;
    this.lampBulbs.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.gantryZ.length; i += 1) {
      let z = this.gantryZ[i]! + dz;
      if (z > 20) z -= this.gantryZ.length * 48;
      this.gantryZ[i] = z;
      t.position.set(0, 0, z);
      t.updateMatrix();
      this.gantries.setMatrixAt(i, t.matrix);
      this.gantryLights.setMatrixAt(i, t.matrix);
    }
    this.gantries.instanceMatrix.needsUpdate = true;
    this.gantryLights.instanceMatrix.needsUpdate = true;

    const c = new THREE.Color();
    this.signData.forEach((s, i) => {
      s.z += dz;
      if (s.z > 25) {
        s.z -= 16 * 19;
        s.y = 4 + Math.random() * 7;
        s.h = 2 + Math.random() * 4;
        s.c = Math.random();
      }
      t.position.set(s.side * (LANE_W * 1.5 + 8.2), s.y, s.z);
      t.scale.set(1, s.h, 1);
      t.updateMatrix();
      this.signs.setMatrixAt(i, t.matrix);
      const pulse = 0.75 + 0.25 * Math.sin(time * 3 + i);
      c.copy(s.c > 0.5 ? pal.neon : pal.neon2).multiplyScalar(pulse * 1.4);
      this.signs.setColorAt(i, c);
    });
    this.signs.instanceMatrix.needsUpdate = true;
    if (this.signs.instanceColor) this.signs.instanceColor.needsUpdate = true;

    // Colours
    this.skyMat.uniforms.uTop!.value.copy(pal.skyTop);
    this.skyMat.uniforms.uHorizon!.value.copy(pal.skyHorizon);
    this.bldMat.uniforms.uWindow!.value.copy(pal.window);
    this.bldMat.uniforms.uNeon!.value.copy(pal.neon);
    this.bldMat.uniforms.uScroll!.value = 0;
    this.gantryLightMat.color.copy(pal.neon).multiplyScalar(1.3);
    this.bulbMat.color.set(0xfff0c8).lerp(pal.window, 0.25).multiplyScalar(1.5);
    this.trackMat.color.set(0xffffff).lerp(pal.ground, 0.25);
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.copy(pal.fog);
    this.rim.color.copy(pal.neon);
    this.hemi.color.copy(pal.skyHorizon).lerp(new THREE.Color(0xaab8ff), 0.6);
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.trackTex.dispose();
    this.walkTex.dispose();
    this.scene.remove(this.group);
  }
}

function mergeBoxes(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  let off = 0;
  for (const g of geos) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i += 1) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i += 1) idx.push(ix.getX(i) + off);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}
