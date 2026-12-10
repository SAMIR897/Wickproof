// Gold and silver: the cast bar shape, the metal material (cast texture, stamped text, melting)
// and the studio lights it reflects. Metal is mostly reflections, so the lights matter most.
import * as THREE from "three";

export const BAR = { L: 2.5, W: 0.95, H: 0.46, topL: 0.93, topW: 0.8 };
export const GOLD = new THREE.Color(1, 0.6, 0.2);
export const SILVER = new THREE.Color(0.9, 0.92, 0.96);
export const STEEL = new THREE.Color(0.5, 0.51, 0.54);

/** A cast bar: a box with round edges, narrower on top. More segments = smoother melting. */
export function barGeometry(L: number, W: number, H: number, r: number, seg: [number, number, number], corner = 4) {
  const geo = new THREE.BoxGeometry(2, 2, 2, seg[0] + corner * 2, seg[1] + corner * 2, seg[2] + corner * 2);
  geo.deleteAttribute("normal");
  geo.deleteAttribute("uv");
  const half = [L / 2, H / 2, W / 2];
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nrm = new Float32Array(pos.count * 3);
  // grid line -> position: `corner` lines go to each rounded edge, the rest to the flat part
  const place = (u: number, axis: number) => {
    const n = seg[axis] + corner * 2;
    const i = Math.round(((u + 1) / 2) * n);
    const flat = half[axis] - r;
    if (i < corner) return -flat - r * Math.tan((1 - i / corner) * (Math.PI / 4));
    if (i > n - corner) return flat + r * Math.tan((1 - (n - i) / corner) * (Math.PI / 4));
    return -flat + ((i - corner) / seg[axis]) * flat * 2;
  };
  const v = new THREE.Vector3();
  const core = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(place(pos.getX(i), 0), place(pos.getY(i), 1), place(pos.getZ(i), 2));
    core.set(
      THREE.MathUtils.clamp(v.x, r - half[0], half[0] - r),
      THREE.MathUtils.clamp(v.y, r - half[1], half[1] - r),
      THREE.MathUtils.clamp(v.z, r - half[2], half[2] - r),
    );
    n.subVectors(v, core).normalize();
    v.copy(core).addScaledVector(n, r);
    const y = v.y / H + 0.5;
    const kx = THREE.MathUtils.lerp(1, BAR.topL, y);
    const kz = THREE.MathUtils.lerp(1, BAR.topW, y);
    // the sides lean in, so their normals lean up
    n.y += (Math.abs(n.x) * (1 - BAR.topL) * L) / 2 / H + (Math.abs(n.z) * (1 - BAR.topW) * W) / 2 / H;
    n.normalize();
    pos.setXYZ(i, v.x * kx, v.y + H / 2, v.z * kz);
    nrm.set([n.x, n.y, n.z], i * 3);
  }
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.clearGroups();
  return geo;
}

/** The stamp on top of a bar, as a texture: red/green = slope, blue = how deep. */
export function stampTexture(metal: string, purity: string) {
  const w = 1536;
  const h = Math.round((w * BAR.W * BAR.topW) / (BAR.L * BAR.topL));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  g.filter = "blur(2.4px)";
  g.fillStyle = "#fff";
  g.strokeStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 ${h * 0.35}px "Bricolage Grotesque", "Arial Narrow", sans-serif`;
  g.fillText("WICKPROOF", w / 2, h * 0.36);
  g.font = `700 ${h * 0.165}px "Bricolage Grotesque", "Arial Narrow", sans-serif`;
  g.textAlign = "left";
  g.fillText(`${metal} ${purity}`, w * 0.145, h * 0.73);
  g.textAlign = "right";
  g.fillText("1 OZ", w * 0.855, h * 0.73);
  g.lineWidth = 9;
  g.strokeRect(w * 0.035, h * 0.09, w * 0.93, h * 0.82);
  const src = g.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);
  const at = (x: number, y: number) => src[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = ((h - 1 - y) * w + x) * 4; // textures start at the bottom
      out[o] = 128 + (at(x + 1, y) - at(x - 1, y)) * 0.49;
      out[o + 1] = 128 + (at(x, y + 1) - at(x, y - 1)) * 0.49;
      out[o + 2] = at(x, y);
      out[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(out, w, h);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

const NOISE = /* glsl */ `
  float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float vnoise(vec3 p){
    p = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6) * p;
    vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x), f.y),
               mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x), f.y), f.z);
  }`;

/** Liquid metal: the right end goes first, the bar slumps and spreads into an uneven pool. */
const MELT = /* glsl */ `
  uniform float uMelt;
  varying float vMelt;
  float meltAt(vec3 p){
    return smoothstep(0., 1., uMelt * 2.25 - (1. - p.x / 1.25) * .52 - vnoise(vec3(p.xz * 2.1, 3.)) * .2);
  }
  vec3 liquid(vec3 p){
    if (uMelt <= 0.) return p;
    float k = meltAt(p), hy = p.y / ${BAR.H.toFixed(2)};
    // the pool: map the bar's rectangle onto a disc, then wobble its edge
    vec2 q = p.xz / vec2(1.25, .475);
    vec2 disc = q * sqrt(max(vec2(0.), 1. - q.yx * q.yx * .5));
    float a = atan(disc.y, disc.x + 1e-4), r = length(disc);
    float edge = 1. + r * r * (.12 * sin(a * 3. + 1.) + .08 * sin(a * 5. + 2.3) + .035 * sin(a * 9. + .7));
    vec2 pool = disc * vec2(1.92, 1.06) * edge + vec2(.25, .02);
    float drip = k * (1. - k) * 4. * (1. - hy) * .10 * sin(p.x * 13. + 2. * vnoise(vec3(p.x * 4.)));
    float run = k * mix(1., k, hy); // the foot spreads before the top
    p.xz = mix(p.xz, pool, run);
    p.z += sign(p.z) * drip;
    float flatTop = mix(1., .24, k);
    float dome = mix(1., sqrt(max(.0, 1. - r * r * .98)), k * k);
    p.y *= flatTop * dome;
    p.y += k * hy * .012 * sin(p.x * 5. + p.z * 7.);
    return p;
  }`;

export type Metal = THREE.MeshPhysicalMaterial & { live: { uMelt: { value: number }; uGlow: { value: number }; uTime: { value: number } } };

export function metal(o: { color: THREE.Color; rough?: number; stamp?: THREE.Texture; melts?: boolean; cast?: number; seams?: boolean }): Metal {
  const m = new THREE.MeshPhysicalMaterial({ color: o.color, metalness: 1, roughness: o.rough ?? 0.2 }) as Metal;
  m.live = { uMelt: { value: 0 }, uGlow: { value: 0 }, uTime: { value: 0 } };
  const cast = o.cast ?? 0.05;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.live, { tStamp: { value: o.stamp ?? null } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vObj;\n${NOISE}${o.melts ? MELT : ""}`)
      .replace(
        "#include <beginnormal_vertex>",
        o.melts
          ? `vec3 objectNormal = normal; vMelt = 0.;
             if (uMelt > 0.) {
               vMelt = meltAt(position);
               vec3 t1 = normalize(abs(normal.y) < .9 ? cross(normal, vec3(0,1,0)) : cross(normal, vec3(1,0,0)));
               vec3 t2 = cross(normal, t1);
               vec3 c = liquid(position);
               vec3 n = cross(liquid(position + t1 * .02) - c, liquid(position + t2 * .02) - c);
               objectNormal = length(n) > 1e-9 ? normalize(n) : normal;
               if (dot(objectNormal, normal) < 0.) objectNormal = -objectNormal;
             }`
          : "#include <beginnormal_vertex>",
      )
      .replace("#include <begin_vertex>", `vec3 transformed = ${o.melts ? "liquid(position)" : "position"}; vObj = position;`);
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec3 vObj; uniform mat3 normalMatrix; uniform float uGlow, uTime;
         ${o.melts ? "varying float vMelt;" : ""} ${o.stamp ? "uniform sampler2D tStamp;" : ""} ${NOISE}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
         roughnessFactor = clamp(roughnessFactor + (vnoise(vObj * 5.) + vnoise(vObj * 13.) * .5 - .75) * ${o.cast === 0 ? ".03" : ".09"} ${o.melts ? "- vMelt * .07" : ""}, .06, 1.);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
         vec3 bumpy = vec3(0.);
         ${
           cast
             ? `vec3 q = vObj * 4.2; vec2 e = vec2(.3, 0.); float n0 = vnoise(q) + .35 * vnoise(q * 3.1);
         bumpy = (vec3(vnoise(q+e.xyy) + .35*vnoise((q+e.xyy)*3.1), vnoise(q+e.yxy) + .35*vnoise((q+e.yxy)*3.1), vnoise(q+e.yyx) + .35*vnoise((q+e.yyx)*3.1)) - n0) * ${(cast * 1.7).toFixed(3)};`
             : ""
         }
         ${
           o.stamp
             ? `vec2 suv = vec2(vObj.x / ${(BAR.L * BAR.topL).toFixed(4)} + .5, .5 - vObj.z / ${(BAR.W * BAR.topW).toFixed(4)});
         float onTop = smoothstep(${(BAR.H - 0.012).toFixed(3)}, ${(BAR.H - 0.004).toFixed(3)}, vObj.y) ${o.melts ? "* (1. - smoothstep(.0, .5, vMelt))" : ""};
         vec3 stamp = texture2D(tStamp, suv).rgb;
         bumpy += vec3(stamp.r - .502, 0., stamp.g - .502) * 2.6 * onTop;
         diffuseColor.rgb *= mix(vec3(1.), vec3(.62, .52, .45), stamp.b * onTop);`
             : ""
         }
         normal = normalize(normal + normalMatrix * bumpy);`,
      )
      // the stamp darkens the colour, so colour must be read after it
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         ${o.seams ? "diffuseColor.rgb *= mix(.28, 1., smoothstep(0., .045, vObj.y));" : ""}
         ${
           o.melts
             ? `float crust = vnoise(vec3(vObj.xz * 3.3 + uTime * .05, uTime * .12)) * .6 + vnoise(vec3(vObj.xz * 8., uTime * .2)) * .4;
         float heat = clamp(vMelt * .95 + uGlow * (.30 + .30 * (1. - vObj.y / .46)) - crust * .78, 0., 1.);
         vec3 fire = mix(vec3(0.), vec3(.42, .025, .0), smoothstep(.0, .28, heat));
         fire = mix(fire, vec3(.86, .16, .004), smoothstep(.22, .55, heat));
         fire = mix(fire, vec3(1.02, .47, .02), smoothstep(.5, .85, heat));
         fire += vec3(1.6, .9, .2) * smoothstep(.86, 1., heat);
         totalEmissiveRadiance += fire; diffuseColor.rgb *= 1. - .6 * smoothstep(.1, .6, heat);`
             : ""
         }`,
      );
  };
  m.customProgramCacheKey = () => `metal-${!!o.stamp}-${!!o.melts}-${!!o.seams}-${cast}`;
  return m;
}

/** Softboxes in a dark room, baked into the reflection map every metal surface uses. */
export function studioLight(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0.012, 0.01, 0.008);
  const panel = (pos: [number, number, number], w: number, h: number, rgb: [number, number, number], power: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  panel([0, 8, -1.5], 9, 2.2, [1, 0.95, 0.86], 7.5); // long box overhead
  panel([0, 7, 5], 12, 1.1, [1, 0.93, 0.82], 5); // second strip, gives the double highlight
  panel([-8.5, 2.6, 1.5], 1.8, 7, [1, 0.86, 0.66], 5.5); // warm key from the left
  panel([8.5, 2.4, 0], 1.3, 7, [0.76, 0.86, 1], 5); // cool rim from the right
  // soft fill behind the camera, brighter at the top so flat faces get a gradient
  panel([0, 5.4, 10], 15, 1.7, [1, 0.92, 0.8], 1.7);
  panel([0, 3.6, 10], 15, 1.7, [1, 0.9, 0.76], 0.8);
  panel([0, 1.9, 10], 15, 1.5, [1, 0.86, 0.7], 0.32);
  panel([0, 2, -10], 14, 1.2, [1, 0.8, 0.55], 1.6); // low glow from the back
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.014, 0.008) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.5;
  room.add(floor);
  const gen = new THREE.PMREMGenerator(renderer);
  const map = gen.fromScene(room, 0.012).texture;
  gen.dispose();
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return map;
}

/** A USDC-style coin face: blue enamel, a ring and a dollar sign. */
export function coinFace() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#dfe4ee";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#1d56c9";
  g.beginPath();
  g.arc(128, 128, 98, 0, 7);
  g.fill();
  g.fillStyle = "#fff";
  g.font = '800 150px "Bricolage Grotesque", sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("$", 128, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
