// The 3D world behind the scroll story: one hall with the bar, the three price columns, the
// order book stacks and the vault at the far end. render(story) poses everything for one frame.
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { BAR, GOLD, SILVER, STEEL, barGeometry, coinFace, metal, stampTexture, studioLight } from "./metal";
import { BOOK_LEVELS } from "./levels";
import { ACTS, clamp01, lerp, ramp, tell, type Story } from "./story";

const DARK = new THREE.Color(0.0045, 0.0035, 0.0025);
const VAULT_Z = -17;
const VAULT_Y = 2.35;
const VAULT_R = 2.2;
const INSIDE = VAULT_Z - 2.7;
const OUTRO_Z = VAULT_Z + 8.2;

/** Where the camera looks at one moment. `w`/`h` is how much of the world must fit on screen. */
type Shot = { at: [number, number, number]; turn: number; tilt: number; w: number; h: number; side: number; drop: number };
/** Keyframes: [story time, landscape, portrait changes]. Act i is pinned from 2i to 2i+1. */
const SHOTS: [number, Shot, Partial<Shot>?][] = [
  [0, { at: [0, 0.42, 0], turn: -10, tilt: 27, w: 3.0, h: 1.9, side: 1, drop: 0 }],
  [1, { at: [0, 0.4, 0], turn: 16, tilt: 20, w: 2.9, h: 1.7, side: 1, drop: 0 }],
  [2, { at: [0.15, 0.22, 0], turn: -20, tilt: 24, w: 3.5, h: 1.7, side: 1, drop: 0 }],
  [3, { at: [0.45, 0.12, 0], turn: 12, tilt: 32, w: 4.5, h: 2.2, side: 1, drop: 0 }],
  [4, { at: [0, 1.15, 0], turn: -16, tilt: 11, w: 4.3, h: 2.9, side: 1, drop: 0 }],
  [5, { at: [0, 1.15, 0], turn: 8, tilt: 8, w: 4.2, h: 2.9, side: 1, drop: 0 }],
  [6, { at: [0, 1.1, 0], turn: 17, tilt: 9, w: 4.3, h: 2.9, side: -1, drop: 0 }],
  [7, { at: [0.22, 0.75, 0], turn: -6, tilt: 15, w: 4.9, h: 2.4, side: -1, drop: 0 }],
  [8, { at: [0.22, 1.15, 0], turn: 12, tilt: 10, w: 4.9, h: 2.9, side: -1, drop: 0 }],
  [9, { at: [0.22, 1.15, 0], turn: -7, tilt: 13, w: 4.9, h: 2.9, side: -1, drop: 0 }],
  [10, { at: [0, 0.7, -0.4], turn: -13, tilt: 17, w: 9.4, h: 2.8, side: 0, drop: 0.36 }, { w: 5.4 }],
  [11, { at: [0, 0.6, -0.2], turn: 9, tilt: 21, w: 8.4, h: 2.6, side: 0, drop: 0.36 }, { w: 4.9 }],
  [12, { at: [1.2, VAULT_Y, VAULT_Z], turn: -9, tilt: 3, w: 8.6, h: 6.0, side: 1, drop: 0 }, { at: [0.5, VAULT_Y, VAULT_Z], w: 6.0 }],
  [13, { at: [0.9, VAULT_Y - 0.1, VAULT_Z], turn: 5, tilt: 4, w: 6.6, h: 5.0, side: 1, drop: 0 }, { at: [0.2, VAULT_Y, VAULT_Z], w: 5.0 }],
  [14, { at: [0, 1.05, INSIDE], turn: -13, tilt: 15, w: 3.1, h: 2.0, side: 1, drop: 0 }],
  [15, { at: [0, 1.0, INSIDE], turn: 13, tilt: 23, w: 2.9, h: 1.8, side: 1, drop: 0 }],
  [16, { at: [0, 0.75, OUTRO_Z], turn: -9, tilt: 13, w: 4.6, h: 2.1, side: 0, drop: 0.08 }, { w: 3.1 }],
  [17, { at: [0, 0.75, OUTRO_Z], turn: 7, tilt: 15, w: 4.3, h: 2.0, side: 0, drop: 0.08 }, { w: 3.0 }],
];

/** Smooth curve through the keyframes, so the camera never stops dead. */
function shotAt(t: number, portrait: boolean): Shot {
  const pick = (i: number): Shot => {
    const k = SHOTS[Math.min(SHOTS.length - 1, Math.max(0, i))];
    return portrait ? { ...k[1], ...k[2] } : k[1];
  };
  const i = Math.min(SHOTS.length - 2, Math.max(0, Math.floor(t)));
  const f = clamp01(t - i);
  const [a, b, c, d] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
  const cr = (p0: number, p1: number, p2: number, p3: number) =>
    0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
  const soft = f * f * (3 - 2 * f);
  return {
    // position and size ease straight from one to the next; only the angles drift through
    at: [0, 1, 2].map((n) => lerp(b.at[n], c.at[n], soft)) as Shot["at"],
    w: lerp(b.w, c.w, soft),
    h: lerp(b.h, c.h, soft),
    side: lerp(b.side, c.side, soft),
    drop: lerp(b.drop, c.drop, soft),
    turn: cr(a.turn, b.turn, c.turn, d.turn),
    tilt: cr(a.tilt, b.tilt, c.tilt, d.tilt),
  };
}

/** Same "random" numbers every time, so the hall always looks the same. */
function dice(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

const COLUMN_X = [-1.35, 0, 1.35];
const COLUMN_TOP = 1.75; // height at $1,800
const heightOf = (price: number) => COLUMN_TOP + (price - 1800) / 125;


export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  private heat!: THREE.Sprite; // glow around the hot bar
  private lamps!: THREE.Sprite; // glow inside the vault
  private floor!: Reflector;
  private size = { w: 1, h: 1, portrait: false };
  private pixelRatio = 1;
  private slowFrames = 0;
  private lastFrame = 0;

  private goldMat;
  private silverMat;
  private bar!: THREE.Mesh;
  private silverBar!: THREE.Mesh;
  private finalBars = new THREE.Group();
  private outroBars = new THREE.Group();
  private vaultRoom = new THREE.Group();
  private frame = 0;
  private insideVault = false;
  private columns: { shaft: THREE.Group; base: THREE.Mesh; ring: THREE.MeshBasicMaterial }[] = [];
  private stacks: { mesh: THREE.InstancedMesh; bars: { side: number; level: number; layer: number; delay: number; wob: number }[]; z: number }[] = [];
  private seam!: THREE.Mesh;
  private door = new THREE.Group();
  private wheel = new THREE.Group();
  private bolts: THREE.Object3D[] = [];
  private coins!: THREE.InstancedMesh;
  private coinSpots: { to: THREE.Vector3; from: THREE.Vector3; delay: number; spin: number; fromTop: number }[] = [];
  private dust!: THREE.Points;
  private m = new THREE.Object3D();

  constructor(private canvas: HTMLCanvasElement) {
    const small = matchMedia("(pointer: coarse)").matches && Math.min(innerWidth, innerHeight) < 700; // a phone
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.pixelRatio = Math.min(devicePixelRatio, small ? 1.75 : 1.5);
    this.scene.background = DARK;
    this.scene.fog = new THREE.Fog(DARK, 10, 34);
    this.scene.environment = studioLight(this.renderer);

    this.goldMat = metal({ color: GOLD, stamp: stampTexture("FINE GOLD", "999.9"), melts: true });
    this.silverMat = metal({ color: SILVER, stamp: stampTexture("FINE SILVER", "999") });
    this.buildBars(small);
    this.buildFloor(small);
    this.buildColumns();
    this.buildStacks();
    this.buildHall(small);
    this.buildVault();
    this.buildCoins();
    this.buildDust(small);
    this.buildGlow();

    this.resize();
    this.warmUp();
  }

  // ---------- building ----------

  private add<T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T {
    o.position.set(x, y, z);
    this.scene.add(o);
    return o;
  }

  private buildBars(small: boolean) {
    const fine = barGeometry(BAR.L, BAR.W, BAR.H, 0.05, small ? [90, 10, 40] : [150, 14, 64], 5);
    const plain = barGeometry(BAR.L, BAR.W, BAR.H, 0.05, [1, 1, 1], 6);
    this.bar = this.add(new THREE.Mesh(fine, this.goldMat));
    this.bar.frustumCulled = false;
    this.silverBar = this.add(new THREE.Mesh(plain, this.silverMat));
    const gold2 = new THREE.Mesh(plain, metal({ color: GOLD, stamp: stampTexture("FINE GOLD", "999.9") }));
    const silver2 = new THREE.Mesh(plain, this.silverMat);
    gold2.position.set(0, BAR.H, 0.04);
    gold2.rotation.y = 0.1;
    silver2.position.set(0.12, 0, -0.1);
    silver2.rotation.y = -0.26;
    this.finalBars.add(gold2, silver2);
    this.add(this.finalBars, 0, 0, INSIDE);
    this.outroBars = this.finalBars.clone();
    this.add(this.outroBars, 0, 0, OUTRO_Z);
  }

  /** Black polished stone: a blurred mirror that fades with distance. */
  private buildFloor(small: boolean) {
    this.floor = new Reflector(new THREE.PlaneGeometry(90, 90), {
      textureWidth: small ? 320 : 512,
      textureHeight: small ? 320 : 512,
      multisample: 0,
      clipBias: 0.001,
      shader: {
        name: "PolishedStone",
        uniforms: { color: { value: DARK }, tDiffuse: { value: null }, textureMatrix: { value: null } },
        vertexShader: /* glsl */ `
          uniform mat4 textureMatrix; varying vec4 vUv4; varying vec3 vW;
          void main(){ vUv4 = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv4; varying vec3 vW;
          void main(){
            vec2 uv = vUv4.xy / vUv4.w; vec3 sum = vec3(0.); float wsum = 0.;
            for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
              float w = 1. / (1. + float(i*i + j*j) * .45);
              sum += min(texture2D(tDiffuse, uv + vec2(float(i) * .0046, float(j) * .006), 2.1).rgb, vec3(3.)) * w; wsum += w;
            }
            vec3 v = normalize(cameraPosition - vW);
            float fres = mix(.13, .85, pow(1. - clamp(v.y, 0., 1.), 3.));
            float far = smoothstep(34., 12., distance(cameraPosition, vW));
            gl_FragColor = vec4(color * 1.6 + sum / wsum * fres * far, 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      },
    });
    (this.floor.material as THREE.ShaderMaterial).uniforms.color.value = DARK; // Reflector sets its own grey
    const tex = this.floor.getRenderTarget().texture;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    // the mirror draws the whole hall again, so refresh it every second frame; it is blurred, nobody can tell
    const mirror = this.floor.onBeforeRender;
    this.floor.onBeforeRender = (...args) => {
      if (this.frame % 2 === 0 && !this.insideVault) mirror.apply(this.floor, args);
    };
    this.floor.rotation.x = -Math.PI / 2;
    this.scene.add(this.floor);
  }

  private lathe(points: [number, number][], mat: THREE.Material, seg = 72) {
    const shape = points.map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(shape, seg);
    return new THREE.Mesh(geo, mat);
  }
  /** A round plate with soft edges. */
  private plate(r: number, h: number, mat: THREE.Material, b = 0.025) {
    const c = Math.SQRT1_2 * b;
    return this.lathe([[0, 0], [r - b, 0], [r - b + c, b - c], [r, b], [r, b], [r, h - b], [r, h - b], [r - b + c, h - b + c], [r - b, h], [r - b, h], [0, h]], mat);
  }

  private buildColumns() {
    const steel = metal({ color: STEEL, rough: 0.3, cast: 0 });
    const gold = metal({ color: GOLD, rough: 0.2, cast: 0 });
    for (const x of COLUMN_X) {
      const shaft = new THREE.Group();
      const body = this.plate(0.42, 3, steel, 0.01);
      body.position.y = -3.04;
      const cap = this.plate(0.5, 0.1, gold);
      cap.position.y = -0.1;
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.475, 0.014, 10, 80), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.14;
      shaft.add(body, cap, ring);
      this.add(shaft, x);
      const base = this.add(this.plate(0.56, 0.12, gold), x);
      this.columns.push({ shaft, base, ring: ringMat });
    }
  }

  private smallBar(corner = 3) {
    return barGeometry(1.0, 0.42, 0.2, 0.026, [1, 1, 1], corner);
  }

  private buildStacks() {
    const geo = this.smallBar();
    const roll = dice(11);
    for (const [key, color, z] of [["gold", GOLD, 0.65], ["silver", SILVER, -1.5]] as const) {
      const bars: (typeof this.stacks)[0]["bars"] = [];
      for (const side of [-1, 1]) {
        const levels = side < 0 ? BOOK_LEVELS[key].bids : BOOK_LEVELS[key].asks;
        levels.forEach((n, level) => {
          for (let layer = 0; layer < n; layer++) bars.push({ side, level, layer, delay: level * 0.07 + layer * 0.035 + (z < 0 ? 0.08 : 0), wob: roll() - 0.5 });
        });
      }
      const mesh = new THREE.InstancedMesh(geo, metal({ color, rough: 0.22, seams: true, cast: 0.035 }), bars.length);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.stacks.push({ mesh, bars, z });
    }
    this.seam = this.add(new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.7, 0.6) })), 0, 0.006, 0);
  }

  /** Walls of bars on both sides of the hall: gold on the left, silver on the right, and strip lights above. */
  private buildHall(small: boolean) {
    const geo = this.smallBar(1); // there are over a thousand of these, far away: keep them simple
    const roll = dice(5);
    for (const [side, color] of [[-1, GOLD], [1, SILVER]] as const) {
      const spots: THREE.Matrix4[] = [];
      for (let z = -3.8; z > VAULT_Z + 1.6; z -= 0.62) {
        for (let col = 0; col < (small ? 2 : 4); col++) {
          const tall = Math.round(3 + roll() * 5 + col * 3.2);
          for (let k = 0; k < tall; k++) {
            this.m.position.set(side * (4.9 + col * 1.12 + (roll() - 0.5) * 0.03), k * 0.201, z + (roll() - 0.5) * 0.04);
            this.m.rotation.set(0, (roll() - 0.5) * 0.07, 0);
            this.m.scale.setScalar(1);
            this.m.updateMatrix();
            spots.push(this.m.matrix.clone());
          }
        }
      }
      const mesh = new THREE.InstancedMesh(geo, metal({ color: color.clone().multiplyScalar(0.5), rough: 0.2, seams: true, cast: 0 }), spots.length);
      spots.forEach((s, i) => mesh.setMatrixAt(i, s));
      this.scene.add(mesh);
    }
    const strip = new THREE.BoxGeometry(5.2, 0.03, 0.07);
    const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.0, 0.55) });
    for (let z = -4; z > VAULT_Z + 1; z -= 2.6) this.add(new THREE.Mesh(strip, light), 0, 6.1, z);
  }

  private buildVault() {
    const steel = metal({ color: STEEL, rough: 0.3, cast: 0 });
    const gold = metal({ color: GOLD, rough: 0.2, cast: 0 });
    const iron = metal({ color: new THREE.Color(0.028, 0.024, 0.02), rough: 0.5, cast: 0 });
    const wallShape = new THREE.Shape([new THREE.Vector2(-16, -1), new THREE.Vector2(16, -1), new THREE.Vector2(16, 12), new THREE.Vector2(-16, 12)]);
    const hole = new THREE.Path();
    hole.absarc(0, VAULT_Y, VAULT_R, 0, Math.PI * 2, true);
    wallShape.holes.push(hole);
    this.add(new THREE.Mesh(new THREE.ExtrudeGeometry(wallShape, { depth: 0.8, bevelEnabled: false, curveSegments: 72 }), iron), 0, 0, VAULT_Z - 0.8);

    const ring = (r: number, t: number, mat: THREE.Material, z: number) => this.add(new THREE.Mesh(new THREE.TorusGeometry(r, t, 20, 128), mat), 0, VAULT_Y, z);
    ring(VAULT_R + 0.13, 0.14, steel, VAULT_Z);
    ring(VAULT_R + 0.4, 0.035, gold, VAULT_Z + 0.02);
    const rivet = new THREE.SphereGeometry(0.06, 16, 10);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const y = VAULT_Y + Math.sin(a) * (VAULT_R + 0.62);
      if (y > 0.1) this.add(new THREE.Mesh(rivet, gold), Math.cos(a) * (VAULT_R + 0.62), y, VAULT_Z + 0.01);
    }

    // the room behind it, only drawn while the door is open
    const inside = (o: THREE.Object3D, x: number, y: number, z: number) => {
      o.position.set(x, y, z);
      this.vaultRoom.add(o);
    };
    this.scene.add(this.vaultRoom);
    const room = new THREE.Mesh(new THREE.CylinderGeometry(VAULT_R + 0.5, VAULT_R + 0.5, 6, 96, 1, true), metal({ color: new THREE.Color(0.1, 0.075, 0.045), rough: 0.42, cast: 0 }));
    (room.material as THREE.Material).side = THREE.BackSide;
    room.rotation.x = Math.PI / 2;
    inside(room, 0, VAULT_Y, VAULT_Z - 3.8);
    inside(new THREE.Mesh(new THREE.CircleGeometry(VAULT_R + 0.5, 72), metal({ color: new THREE.Color(0.09, 0.07, 0.045), rough: 0.45, cast: 0 })), 0, VAULT_Y, VAULT_Z - 6.7);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.55, 0.7) });
    for (const z of [VAULT_Z - 1.4, VAULT_Z - 3.6, VAULT_Z - 5.8]) inside(new THREE.Mesh(new THREE.TorusGeometry(VAULT_R + 0.42, 0.022, 12, 96), glow), 0, VAULT_Y, z);
    inside(new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.36, 5.9), metal({ color: new THREE.Color(0.035, 0.03, 0.026), rough: 0.3, cast: 0 })), 0, 0.2, VAULT_Z - 3.75);

    // the door, hinged on the right
    const R = VAULT_R - 0.03;
    const leaf = new THREE.Group();
    const disc = (r: number, h: number, mat: THREE.Material, z: number) => {
      const d = this.plate(r, h, mat, 0.04);
      d.rotation.x = Math.PI / 2;
      d.position.z = z;
      leaf.add(d);
    };
    disc(R, 0.5, steel, -0.25);
    disc(R - 0.34, 0.6, iron, -0.3);
    disc(1.1, 0.68, steel, -0.34);
    disc(0.6, 0.76, gold, -0.38);
    disc(0.34, 0.84, steel, -0.42);
    const spoke = barGeometry(0.72, 0.1, 0.1, 0.015, [1, 1, 1], 2);
    const bolt = new THREE.CylinderGeometry(0.075, 0.075, 0.6, 24);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      for (const z of [0.3, -0.34]) {
        const s = new THREE.Mesh(spoke, gold);
        s.position.set(Math.cos(a) * 1.46, Math.sin(a) * 1.46, z - 0.04);
        s.rotation.set(0, 0, a);
        leaf.add(s);
      }
      const b = new THREE.Mesh(bolt, gold);
      b.userData.a = a;
      b.rotation.z = a - Math.PI / 2;
      leaf.add(b);
      this.bolts.push(b);
    }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.05, 16, 72), gold);
    this.wheel.add(rim);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.95, 16), gold);
      arm.rotation.z = (i * Math.PI) / 3;
      this.wheel.add(arm);
    }
    this.wheel.position.z = 0.66;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 32), gold);
    hub.rotation.x = Math.PI / 2;
    hub.position.z = 0.5;
    leaf.add(this.wheel, hub);
    leaf.position.x = -(VAULT_R + 0.25);
    this.door.add(leaf);
    this.add(this.door, VAULT_R + 0.25, VAULT_Y, VAULT_Z + 0.12);
  }

  private buildCoins() {
    const roll = dice(23);
    const stacks: [number, number, number][] = []; // x, z, how many coins
    for (let i = 0; i < 9; i++) stacks.push([(i - 4) * 0.46, VAULT_Z - 4.9, 17 + Math.round(roll() * 15)]);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) stacks.push([s * (1.72 + (i % 2) * 0.2), VAULT_Z - 1.2 - i * 0.66, 5 + Math.round(roll() * 11)]);
    for (const [x, z, n] of stacks) {
      for (let k = 0; k < n; k++) {
        this.coinSpots.push({
          to: new THREE.Vector3(x + (roll() - 0.5) * 0.03, 0.4 + k * 0.066, z + (roll() - 0.5) * 0.03),
          from: new THREE.Vector3(0.4 + roll() * 3.4, 0.4 + roll() * 1.6, VAULT_Z + 8 + roll() * 3),
          delay: (k / 32) * 0.5 + roll() * 0.2,
          spin: 4 + roll() * 8,
          fromTop: n - 1 - k,
        });
      }
    }
    const geo = new THREE.CylinderGeometry(0.21, 0.21, 0.062, 40);
    const side = metal({ color: new THREE.Color(0.8, 0.84, 0.92), rough: 0.25, cast: 0 });
    const face = new THREE.MeshPhysicalMaterial({ map: coinFace(), metalness: 0.35, roughness: 0.28 });
    this.coins = new THREE.InstancedMesh(geo, [side, face, face], this.coinSpots.length);
    this.coins.frustumCulled = false;
    this.scene.add(this.coins);
  }

  /** Fine gold dust hanging in the air, all the way down the hall. */
  private buildDust(small: boolean) {
    const n = small ? 260 : 620;
    const roll = dice(77);
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set([(roll() - 0.5) * 13, roll() * 6, 8 - roll() * 28], i * 3);
      seed[i] = roll();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uDrift: { value: 0 }, uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime, uDrift, uPx; varying float vA;
        void main(){
          vec3 p = position;
          p.y = mod(p.y + uTime * (.05 + seed * .07) + uDrift * (.25 + seed * .5), 6.);
          p.x += sin(uTime * .3 + seed * 40.) * .18;
          vec4 v = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * v;
          gl_PointSize = uPx * (.5 + seed * 1.3) * 17. / max(1., -v.z);
          float twinkle = .35 + .65 * pow(.5 + .5 * sin(uTime * (1. + seed * 2.) + seed * 90.), 3.);
          vA = twinkle * smoothstep(.8, 3.5, -v.z) * smoothstep(26., 8., -v.z) * smoothstep(0., .4, p.y) * smoothstep(6., 5., p.y);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1., .72, .34) * 1.3, vA * smoothstep(.5, .0, d) * .75);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  /** Draw every part once while the page is still fading in, so nothing stutters on first sight. */
  private warmUp() {
    const draw = (t: number) => {
      const acts = ACTS.map((_, i) => i);
      const s = tell({ p: acts.map((i) => clamp01(t - 2 * i)), x: acts.map((i) => clamp01(t - 2 * i - 1)), t });
      this.frame = 0;
      this.aim(s, { x: 0, y: 0 });
      this.pose(s, 0);
      this.renderer.render(this.scene, this.camera);
    };
    for (const t of [0, 2.8, 4.6, 6.9, 10.6, 12.8, 14.5, 16.5]) draw(t);

    // Then time a few heavy views and settle on a resolution this device can hold, before the
    // visitor scrolls. Changing it later means new buffers, which shows up as a hitch.
    const gl = this.renderer.getContext();
    const px = new Uint8Array(4);
    const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the GPU
    finish();
    const start = performance.now();
    for (const t of [4.6, 10.6, 12.8]) draw(t);
    finish();
    const ms = (performance.now() - start) / 3;
    const budget = 12;
    if (ms > budget) {
      this.pixelRatio = Math.max(1, this.pixelRatio * Math.sqrt(budget / ms));
      this.resize();
    }
    this.lastFrame = performance.now();
  }

  /** Soft light around hot and lit things. Two sprites, instead of a blur over the whole screen. */
  private buildGlow() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 10; i++) fade.addColorStop(i / 10, `rgba(255,255,255,${((1 - i / 10) ** 2.4).toFixed(4)})`);
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(c);
    const glow = (r: number, gr: number, b: number) =>
      this.add(new THREE.Sprite(new THREE.SpriteMaterial({ map, color: new THREE.Color(r, gr, b), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })));
    this.heat = glow(0.9, 0.3, 0.05);
    this.heat.material.depthTest = false; // otherwise the floor cuts it in half
    this.lamps = glow(0.5, 0.27, 0.09);
    this.lamps.position.set(0, VAULT_Y, VAULT_Z - 4.5);
    this.lamps.scale.setScalar(8);
  }

  // ---------- every frame ----------

  resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    this.size = { w, h, portrait: w / h < 1 };
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    (this.dust.material as THREE.ShaderMaterial).uniforms.uPx.value = this.pixelRatio;
  }

  private aim(s: Story, sway: { x: number; y: number }) {
    const { w, h, portrait } = this.size;
    const shot = shotAt(s.t, portrait);
    const cam = this.camera;
    cam.fov = portrait ? 42 : 32;
    cam.aspect = w / h;
    // the part of the screen the subject may use: beside the text, or above it on tall screens
    const centred = 1 - Math.abs(shot.side);
    const short = h < 520;
    const roomW = portrait ? (h < 700 && s.t > 15 ? lerp(0.9, 0.66, ramp(s.t, 15.2, 16)) : 0.9) : lerp(short ? 0.5 : 0.54, 0.96, centred);
    const roomH = portrait ? 0.36 : lerp(0.74, 0.52, centred);
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const dist = Math.max(shot.w / (2 * tanV * cam.aspect * roomW), shot.h / (2 * tanV * roomH));
    const turn = THREE.MathUtils.degToRad(shot.turn + sway.x * 3);
    const tilt = THREE.MathUtils.degToRad(Math.max(2, shot.tilt + sway.y * 1.6));
    const [x, y, z] = shot.at;
    cam.position.set(x + Math.sin(turn) * Math.cos(tilt) * dist, y + Math.sin(tilt) * dist, z + Math.cos(turn) * Math.cos(tilt) * dist);
    cam.lookAt(x, y, z);
    // slide the picture so the subject sits in its part of the screen
    const shiftX = portrait ? 0 : shot.side * 0.215;
    // on small phones the footer needs more room, so its bars move further up and back
    const tight = portrait && h < 700 ? ramp(s.t, 15.2, 16) : 0;
    const shiftY = portrait ? -0.225 - 0.055 * tight : shot.drop * 0.5;
    cam.setViewOffset(w, h, -shiftX * w, -shiftY * h, w, h);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist + 1.5;
    fog.far = dist + 25;
    cam.updateMatrixWorld();
  }

  private pose(s: Story, time: number) {
    const portrait = this.size.portrait;
    this.insideVault = s.t > 14 && s.t < 15;
    // --- the bar ---
    const heroOut = ramp(s.x[0] + s.p[1], 0.05, 0.95);
    const up = s.columns;
    const markTop = heightOf(s.prices.mark);
    const barY = lerp(BAR.H * (1 - heroOut) + Math.sin(heroOut * Math.PI) * 0.55, markTop, up) - s.gone * 3.4;
    const big = 1 + 0.4 * up;
    this.bar.position.set(0, barY, 0);
    this.bar.scale.set(big, 1 + 0.12 * up, 1 + 0.08 * up);
    this.bar.rotation.y = lerp(0.36, 0, heroOut);
    this.bar.visible = s.gone < 1;
    this.goldMat.live.uMelt.value = s.melt * (1 - s.gone);
    this.goldMat.live.uGlow.value = s.glow;
    this.goldMat.live.uTime.value = time;
    this.silverBar.position.set(0.15 + heroOut * 3.5, -heroOut * 0.2, -0.3 - heroOut * 4);
    this.silverBar.rotation.y = -0.26 - heroOut * 0.25;
    this.silverBar.visible = s.t < 2.2;

    const hot = Math.max(this.goldMat.live.uMelt.value, s.glow * 0.45) * (1 - s.gone);
    this.heat.visible = hot > 0.01;
    this.heat.position.set(0.2, barY + 0.15, -0.2);
    this.heat.scale.set(7.5, 3.6, 1);
    this.heat.material.opacity = hot * 0.42;
    this.lamps.visible = s.door > 0;
    this.lamps.material.opacity = s.door;

    // --- three columns, as tall as their price ---
    const values = [s.prices.oracle, s.prices.mid, s.prices.last];
    this.columns.forEach(({ shaft, base, ring }, i) => {
      const rise = ramp(up, i * 0.06, 0.88 + i * 0.06);
      const top = heightOf(values[i]);
      // a column can push the bar up but never go through it: the bar rests on the middle price
      shaft.position.y = Math.min(lerp(-0.2, top, rise) - s.gone * 3.4, barY - 0.006);
      const b = ramp(up, 0, 0.3) * (1 - ramp(s.gone, 0.5, 1));
      base.scale.set(b, b, b);
      shaft.visible = base.visible = b > 0.001;
      const alarm = clamp01((1775 - values[i]) / 40);
      ring.color.setRGB(lerp(1.3, 4.2, alarm), lerp(0.75, 0.16, alarm), lerp(0.3, 0.07, alarm));
    });

    // --- the order book ---
    const booked = s.stacks > 0 && s.t < 13.2;
    const gap = portrait ? 0.5 : 0.78;
    const step = portrait ? 0.5 : 1.1;
    const turned = portrait ? Math.PI / 2 : 0;
    this.seam.visible = booked;
    this.seam.scale.z = ramp(s.stacks, 0, 0.4) * 9;
    for (const { mesh, bars, z } of this.stacks) {
      mesh.visible = booked;
      if (!booked) continue;
      bars.forEach((b, i) => {
        const f = clamp01((s.stacks - b.delay) / 0.34);
        const drop = 1 - (1 - f) * (1 - f) * (1 - f);
        const best = b.level === 0 && b.layer === 0 && z > 0;
        const meet = best ? s.fill : 0;
        const x = b.side * (gap + b.level * step);
        this.m.position.set(
          lerp(x, b.side * 0.001, meet) + b.wob * 0.03,
          b.layer * 0.201 + (1 - drop) * (5 + b.layer * 0.4) + meet * (b.side > 0 ? 0.201 : 0) + Math.sin(meet * Math.PI) * 0.25,
          z + b.wob * 0.03,
        );
        this.m.rotation.set((1 - drop) * b.wob * 0.9, turned + b.wob * 0.06 + (1 - drop) * b.wob * 2, (1 - drop) * b.wob * 0.7);
        this.m.scale.setScalar(f > 0 ? 1 : 0);
        this.m.updateMatrix();
        mesh.setMatrixAt(i, this.m.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }

    // --- the vault ---
    this.wheel.rotation.z = -ramp(s.door, 0, 0.5) * Math.PI * 1.5;
    const drawn = ramp(s.door, 0.12, 0.45);
    for (const b of this.bolts) {
      const r = lerp(VAULT_R - 0.12, VAULT_R - 0.42, drawn);
      b.position.set(Math.cos(b.userData.a) * r, Math.sin(b.userData.a) * r, 0);
    }
    this.door.rotation.y = ramp(s.door, 0.34, 1) * THREE.MathUtils.degToRad(118);
    this.vaultRoom.visible = s.door > 0;
    this.coins.visible = s.coins > 0 && s.door > 0;
    if (this.coins.visible) {
      this.coinSpots.forEach((c, i) => {
        const f = clamp01((s.coins - c.delay) / 0.3);
        const e = f * f * (3 - 2 * f);
        this.m.position.lerpVectors(c.from, c.to, e);
        this.m.position.y += Math.sin(e * Math.PI) * 1.5;
        const air = 1 - ramp(f, 0.7, 1);
        this.m.rotation.set(air * c.spin, i, air * c.spin * 0.6);
        this.m.scale.setScalar(ramp(f, 0, 0.12));
        if (s.payout > 0 && c.fromTop < 5) {
          // withdraw: the top coins lift off and leave over the bars
          const u = ramp(s.payout, c.fromTop * 0.07, c.fromTop * 0.07 + 0.6);
          this.m.position.x += u * (2.2 - c.to.x * 0.5);
          this.m.position.y += u * 1.5 + Math.sin(u * Math.PI) * 0.5;
          this.m.position.z += u * 1.2;
          this.m.rotation.set(u * c.spin, i, u * c.spin * 0.5);
          this.m.scale.setScalar(1 - ramp(u, 0.75, 1));
        }
        this.m.updateMatrix();
        this.coins.setMatrixAt(i, this.m.matrix);
      });
      this.coins.instanceMatrix.needsUpdate = true;
    }
    this.finalBars.visible = s.finale > 0 && s.door > 0;
    this.finalBars.position.y = lerp(-0.75, 0.38, s.finale);
    this.finalBars.rotation.y = lerp(-0.9, -0.12, s.finale) + s.p[7] * 0.3;
    this.outroBars.visible = s.outro > 0;
    this.outroBars.position.y = lerp(-1.1, 0, s.outro);
    this.outroBars.rotation.y = lerp(0.7, 0.08, s.outro) - s.p[8] * 0.16;

    // light slides over the metal as you scroll, and very slowly on its own
    this.scene.environmentRotation.y = Math.sin(s.t * 0.9 + 0.9) * 0.28 + Math.sin(time * 0.22) * 0.07;
    const d = (this.dust.material as THREE.ShaderMaterial).uniforms;
    d.uTime.value = time;
    d.uDrift.value = s.t * 0.9;
  }

  render(s: Story, time: number, sway: { x: number; y: number }, moving: boolean) {
    this.frame++;
    this.aim(s, sway);
    this.pose(s, time);
    this.renderer.render(this.scene, this.camera);
    this.keepUp(moving);
  }

  /** If the device still can't hold a smooth frame rate, draw fewer pixels, but only while the page is at rest. */
  private keepUp(moving: boolean) {
    const now = performance.now();
    const ms = now - this.lastFrame;
    this.lastFrame = now;
    if (ms > 200) return; // a paused tab, not a slow frame
    this.slowFrames = clamp01(this.slowFrames + (ms > 24 ? 0.02 : -0.012));
    if (moving || this.slowFrames < 0.9 || this.pixelRatio <= 0.8) return;
    this.slowFrames = 0;
    this.pixelRatio = Math.max(0.8, this.pixelRatio * 0.8);
    this.resize();
  }

  /** Screen position (px) of the front of column i, for its price label. */
  columnLabel(i: number) {
    const v = new THREE.Vector3(COLUMN_X[i], 0.3, 0.5).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  dispose() {
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      for (const m of [mesh.material].flat()) m?.dispose();
    });
    this.scene.environment?.dispose();
    this.floor.dispose();
    this.renderer.dispose();
  }
}
