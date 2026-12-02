// Helicopter passenger POV over a Tashkent-like city — 3D blocking (clay), 12 s, 1080x1920, 24 fps
// Every frame is a pure function of t.
import * as THREE from 'three';
function params0() { return new URLSearchParams(location.search); }
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const W = 1080, H = 1920, FPS = 24, TOTAL = 12;
const params = new URLSearchParams(location.search);

// ---------- helpers ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const smoother = u => u * u * u * (u * (u * 6 - 15) + 10);
const lerp = (a, b, u) => a + (b - a) * u;
const D = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
const h2 = (a, b) => hash(a * 57.31 + b * 113.7 + 0.123);

// ---------- renderer (live) ----------
const glCanvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// ---------- look ----------
const SUN_DIR = V(0.55, 0.26, -1).normalize();      // world, towards the sun (low, late afternoon)
const SUN_COL = new THREE.Color(1.0, 0.86, 0.70);
const FOG_COL = new THREE.Color(0.86, 0.80, 0.74);
const clay = (g, rough = 0.92) => new THREE.MeshStandardMaterial({ color: new THREE.Color(g, g * 0.985, g * 0.96), roughness: rough, metalness: 0 });

// ===================================================================
// CITY SCENE (world space)
// ===================================================================
const city = new THREE.Scene();
city.fog = new THREE.FogExp2(FOG_COL, 0.00024);

// sky dome
const sky = new THREE.Mesh(new THREE.SphereGeometry(8000, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { sunDir: { value: SUN_DIR } },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 sunDir; varying vec3 vD;
  void main(){
    float y = vD.y;
    vec3 hor = vec3(0.98,0.88,0.78)*1.05, zen = vec3(0.50,0.60,0.78)*0.85;
    vec3 col = mix(hor, zen, pow(clamp(y,0.,1.),0.55));
    col = mix(col, vec3(0.86,0.80,0.74), smoothstep(0.02,-0.05,y));
    float s = max(dot(normalize(vD), sunDir), 0.);
    col += vec3(1.0,0.75,0.5)*(pow(s,8.)*0.35 + pow(s,64.)*0.8) + vec3(1.,0.9,0.75)*smoothstep(0.99965,0.9999,s)*5.;
    gl_FragColor = vec4(pow(col/(col+0.35)*1.25, vec3(1.0/2.2)),1.);
  }`,
}));
sky.frustumCulled = false; sky.renderOrder = -1;
city.add(sky);

// lights
const sunC = new THREE.DirectionalLight(SUN_COL, 3.2);
sunC.castShadow = true;
sunC.shadow.mapSize.set(2048, 2048);
sunC.shadow.bias = -0.0004; sunC.shadow.normalBias = 0.6;
const scc = sunC.shadow.camera; scc.left = -1700; scc.right = 1700; scc.top = 1700; scc.bottom = -1700; scc.near = 10; scc.far = 9000;
city.add(sunC, sunC.target);
city.add(new THREE.HemisphereLight(new THREE.Color(0.72, 0.80, 0.98), new THREE.Color(0.55, 0.50, 0.45), 1.15));

// ground
const ground = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000), clay(0.52, 1));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
city.add(ground);

// building material with procedural floors/windows (clay, faded with distance)
const bldMat = clay(0.80);
bldMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vON;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvON = normal;\n{ vec4 wp = vec4(transformed,1.0);\n#ifdef USE_INSTANCING\n wp = instanceMatrix*wp;\n#endif\n vWP = (modelMatrix*wp).xyz; }');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vON;')
    .replace('#include <color_fragment>', `#include <color_fragment>
    if (abs(vON.y) < 0.5) {
      float fade = 1.0 - smoothstep(700.0, 2200.0, distance(vWP, cameraPosition));
      float u = abs(vON.x) > 0.5 ? vWP.z : vWP.x;
      float fy = fract(vWP.y / 3.0);
      float fu = fract(u / 3.3);
      float win = step(0.38, fy) * step(fy, 0.80) * step(0.22, fu) * step(fu, 0.74) * step(2.8, vWP.y);
      diffuseColor.rgb *= 1.0 - fade * (0.30 * win + 0.10 * (1.0 - smoothstep(0.0, 0.07, fy)));
    }`);
};

const boxes = []; // [x, z, w, d, h, shade]
const trees = []; // [x, z, r, h]
const add = (x, z, w, d, h, s = 1) => boxes.push([x, z, w, d, h, s]);
const tree = (x, z, r) => { const d = Math.hypot(x, (z + 300) * 0.7); if (d > 2600 && h2(x, z) > 0.25) return; if (d > 1500 && h2(z, x) > 0.6) return; trees.push([x, z, r * (d > 1500 ? 1.3 : 1), r * (0.8 + 0.4 * h2(x, z))]); };

// canal (Ankhor-like), sinuous along x
const canalZ = x => -1900 + 90 * Math.sin(x * 0.0021) + 40 * Math.sin(x * 0.0057 + 1.3);
const inCanal = (x, z, m = 0) => Math.abs(z - canalZ(x)) < 22 + m;
// special zones
const PARK = { x: -1500, z: -2700, r: 230 };
const CITYC = { x: 99999, z: 0 };  // tower cluster
const MOSQUE = { x: -1700, z: -1500 };
const TVT = { x: 380, z: -4300 };
const TC = { x0: -560, x1: 560, z0: -900, z1: 220 };
const inTC = (x, z) => x > TC.x0 && x < TC.x1 && z > TC.z0 && z < TC.z1;
const inPark = (x, z) => Math.hypot(x - PARK.x, (z - PARK.z) * 1.3) < PARK.r;

const B = 400, ROAD = 38;
for (let bx = -9; bx <= 9; bx++) for (let bz = -13; bz <= 2; bz++) {
  const x0 = bx * B + ROAD / 2, z0 = bz * B + ROAD / 2, size = B - ROAD;
  const cx = x0 + size / 2, cz = z0 + size / 2;
  const far = Math.hypot(cx - 100, (cz + 1200) * 0.8);
  if (far > 5200) continue;
  const r = h2(bx, bz);
  const nearCityC = Math.hypot(cx - CITYC.x, cz - CITYC.z) < 300;
  if (x0 < TC.x1 && x0 + size > TC.x0 && z0 < TC.z1 && z0 + size > TC.z0) continue;
  // avenue trees
  for (let s = 6; s < B; s += 15) {
    tree(bx * B + s, bz * B + 4, 3.2 + h2(s, bz));
    tree(bx * B + 4, bz * B + s, 3.2 + h2(bx, s));
    tree(bx * B + s, bz * B + ROAD - 4, 3.0 + h2(s + 1, bz));
    tree(bx * B + ROAD - 4, bz * B + s, 3.0 + h2(bx + 1, s));
  }
  if (nearCityC) {
    // modern towers (kept moderate)
    for (let i = 0; i < 9; i++) {
      const tx = x0 + 40 + h2(i, 1) * (size - 80), tz = z0 + 40 + h2(i, 2) * (size - 80);
      const w = 22 + h2(i, 3) * 18, hgt = 55 + h2(i, 4) * 60;
      add(tx, tz, w, w * (0.8 + 0.4 * h2(i, 5)), hgt, 0.95);
      add(tx, tz, w + 16, w + 16, 8, 1);
    }
    for (let i = 0; i < 40; i++) tree(x0 + h2(i, 9) * size, z0 + h2(i, 8) * size, 4);
    continue;
  }
  if (r < 0.36) {
    // mahalla: low houses with courtyards, narrow lanes
    const P = 21;
    for (let i = 0; i * P < size - 4; i++) for (let j = 0; j * P < size - 4; j++) {
      if (i % 4 === 3 || j % 6 === 5) continue; // lanes
      const px = x0 + i * P + P / 2, pz = z0 + j * P + P / 2;
      if (inCanal(px, pz, 6) || inPark(px, pz)) continue;
      const k = h2(px, pz);
      const w = 9 + k * 7, d = 8 + h2(pz, px) * 7, hh = 3.2 + (k > 0.7 ? 3.2 : 0) + h2(k, 3) * 0.8;
      add(px + (h2(i, j) - 0.5) * 4, pz + (h2(j, i) - 0.5) * 4, w, d, hh, 0.92 + 0.12 * h2(i * 3, j));
      if (k > 0.45) add(px + 5, pz - 6, 5 + k * 3, 4, 2.6, 0.9);
      if (h2(px + 1, pz) > 0.35) tree(px - 6, pz + 6, 2.6 + 1.6 * h2(px, 7));
    }
  } else if (r < 0.80) {
    // mikrorayon: 4-9 storey panel slabs in rows
    const rot = h2(bx + 5, bz) > 0.5;
    let row = 0;
    for (let a = 26; a < size - 20; a += 46, row++) {
      let b = 20 + h2(row, bx) * 20;
      while (b < size - 50) {
        const len = 60 + h2(a, b) * 60, floors = h2(b, a) > 0.72 ? 9 : (h2(a + b, 3) > 0.85 ? 12 : 4 + Math.floor(h2(b, row) * 2));
        const hgt = floors * 3 + 0.6;
        const lx = rot ? x0 + a : x0 + b + len / 2, lz = rot ? z0 + b + len / 2 : z0 + a;
        if (!inCanal(lx, lz, 30) && !inPark(lx, lz)) {
          if (rot) add(lx, lz, 12.5, len, hgt); else add(lx, lz, len, 12.5, hgt);
          for (let q = 0; q < 2; q++) {
            const o = (q - 0.5) * len * 0.5;
            if (rot) add(lx, lz + o, 6, 5, hgt + 2.2, 0.95); else add(lx + o, lz, 5, 6, hgt + 2.2, 0.95);
          }
          for (let q = 0; q < 6; q++) {
            const o = (h2(q, lx) - 0.5) * len;
            if (rot) tree(lx + 18, lz + o, 3 + 2 * h2(q, lz)); else tree(lx + o, lz + 18, 3 + 2 * h2(q, lz));
          }
        }
        b += len + 18 + h2(b, 7) * 20;
      }
    }
    if (h2(bx, bz + 9) > 0.5) add(cx + 60, cz - 40, 50, 34, 7, 0.95); // school / kindergarten
  } else if (r < 0.88) {
    // park block
    for (let i = 0; i < 700; i++) {
      const px = x0 + h2(i, bx * 7 + bz) * size, pz = z0 + h2(bz * 3 + bx, i) * size;
      if (!inCanal(px, pz, 4)) tree(px, pz, 3 + 3 * h2(i, 77));
    }
  } else {
    // mixed / commercial
    for (let i = 0; i < 14; i++) {
      const px = x0 + 30 + h2(i, bx + 11) * (size - 60), pz = z0 + 30 + h2(bz + 13, i) * (size - 60);
      if (inCanal(px, pz, 30) || inPark(px, pz)) continue;
      add(px, pz, 25 + h2(i, 1) * 35, 20 + h2(i, 2) * 35, 8 + h2(i, 3) * (h2(i, 4) > 0.8 ? 40 : 18), 0.95);
    }
    for (let i = 0; i < 120; i++) tree(x0 + h2(i, 31 + bx) * size, z0 + h2(bz, i + 31) * size, 3.5);
  }
}
// central park with pond
for (let i = 0; i < 2600; i++) {
  const a = hash(i * 1.7) * Math.PI * 2, rr = Math.sqrt(hash(i * 3.1)) * PARK.r;
  const px = PARK.x + Math.cos(a) * rr, pz = PARK.z + Math.sin(a) * rr / 1.3;
  if (Math.hypot(px - PARK.x - 40, (pz - PARK.z) * 1.6) < 85) continue; // pond
  tree(px, pz, 3.5 + 3 * hash(i * 9.1));
}
// canal banks trees
for (let x = -3600; x < 3600; x += 11) { tree(x, canalZ(x) - 28, 3.5 + 2 * hash(x)); tree(x + 5, canalZ(x + 5) + 28, 3.5 + 2 * hash(x + 3)); }

// ---------- Tashkent City ----------
{
  const glass = bldMat.clone(); glass.onBeforeCompile = bldMat.onBeforeCompile; glass.color.setScalar(0.62); glass.roughness = 0.3;
  const lawnMat = clay(0.58, 1), pathMat = clay(0.74, 1), trackMat = clay(0.46, 1);
  const water = new THREE.MeshStandardMaterial({ color: 0x5a5c5e, roughness: 0.12, metalness: 0 });
  const flat = (geo, mat, x, y, z, sx = 1, sz = 1) => { const o = new THREE.Mesh(geo, mat); o.rotation.x = -Math.PI / 2; o.scale.set(sx, sz, 1); o.position.set(x, y, z); o.receiveShadow = true; city.add(o); return o; };
  const solid = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; city.add(o); return o; };
  // park lawn, lake, running track, round garden, amphitheatre
  flat(new THREE.PlaneGeometry(1, 1), lawnMat, -15, 0.2, -395, 650, 460);
  flat(new THREE.CircleGeometry(1, 64), water, -70, 0.35, -470, 150, 38);
  flat(new THREE.CircleGeometry(1, 64), water, 60, 0.36, -448, 95, 34);
  flat(new THREE.CircleGeometry(1, 48), water, -190, 0.37, -485, 40, 22);
  flat(new THREE.RingGeometry(0.965, 1, 96), trackMat, -10, 0.4, -455, 215, 115);
  for (const r of [100, 75, 50]) flat(new THREE.RingGeometry(r - 3, r, 96), pathMat, -20, 0.45, -275);
  for (let a = 0; a < 8; a++) { const p = flat(new THREE.PlaneGeometry(3, 100), pathMat, -20 + Math.cos(a * Math.PI / 4) * 50, 0.44, -275 + Math.sin(a * Math.PI / 4) * 50); p.rotation.z = a * Math.PI / 4 + Math.PI / 2; }
  solid(new THREE.CylinderGeometry(9, 9, 4, 32), pathMat, -20, 2, -275);
  for (let i = 0; i < 6; i++) { const st = solid(new THREE.CylinderGeometry(24 + i * 5, 24 + i * 5, 0.8 * (6 - i), 32, 1, false, Math.PI * 0.15, Math.PI * 0.7), pathMat, -40, 0.4 * (6 - i), -555); void st; }
  for (let i = 0; i < 1400; i++) {
    const x = -330 + hash(i * 3.7) * 630, z = -620 + hash(i * 5.3) * 450;
    if (Math.hypot((x + 20) / 100, (z + 275) / 100) < 1.02 && hash(i) > 0.15) continue;
    if (Math.hypot((x + 10) / 225, (z + 455) / 125) < 0.82) continue; // lake zone
    tree(x, z, 2.5 + 2.5 * hash(i * 9.9));
  }
  // Hilton-like wavy tower (SW corner of the park)
  for (let k = 0; k < 13; k++) solid(new THREE.BoxGeometry(44, 9, 30), glass, -330 + 4 * Math.sin(k * 0.55), 4.5 + k * 9, -175 + 2 * Math.cos(k * 0.5));
  solid(new THREE.BoxGeometry(110, 14, 70), clay(0.78), -330, 7, -110);
  // Nest-One-like tallest tower + podium (east)
  solid(new THREE.BoxGeometry(150, 22, 90), clay(0.78), 250, 11, -640);
  solid(new THREE.BoxGeometry(46, 200, 40), glass, 235, 100, -660);
  solid(new THREE.BoxGeometry(38, 50, 34), glass, 235, 225, -660);
  solid(new THREE.BoxGeometry(20, 22, 18), clay(0.8), 235, 261, -660);
  // more glass towers and the mall with a glass dome (east side of the park)
  solid(new THREE.BoxGeometry(48, 140, 36), glass, 340, 70, -560);
  solid(new THREE.BoxGeometry(40, 118, 40), glass, 420, 59, -660);
  solid(new THREE.BoxGeometry(36, 96, 30), glass, 380, 48, -420);
  solid(new THREE.BoxGeometry(150, 28, 110), clay(0.8), 470, 14, -160);
  { const d = solid(new THREE.SphereGeometry(28, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass, 470, 28, -160); d.scale.y = 0.55; }
  // new residential courtyard blocks north of the park (9-12 floors)
  for (const z of [-720, -840]) for (let x = -500; x <= 420; x += 130) {
    if (z === -720 && x > 100) continue;
    const h = (h2(x, z) > 0.5 ? 12 : 9) * 3.2, W = 100, Dd = 80, t = 14;
    add(x, z - Dd / 2 + t / 2, W, t, h, 1.02); add(x, z + Dd / 2 - t / 2, W, t, h, 1.02);
    add(x - W / 2 + t / 2, z, t, Dd - 2 * t, h, 1.02); add(x + W / 2 - t / 2, z, t, Dd - 2 * t, h, 1.02);
    for (let q = 0; q < 5; q++) tree(x + (h2(q, x) - 0.5) * 60, z + (h2(z, q) - 0.5) * 40, 3);
  }
  // residential slabs west and south-west
  for (let i = 0; i < 6; i++) { add(-480, -260 - i * 75, 90, 14, 30, 1); }
}
// instanced buildings
{
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geo, bldMat, boxes.length);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  boxes.forEach(([x, z, w, d, hgt, s], i) => {
    m.makeScale(w, hgt, d); m.setPosition(x, 0, z); mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.setScalar(s));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  city.add(mesh);
  console.log('GPU buildings', boxes.length, 'trees', trees.length);
}
// instanced trees
{
  const geo = mergeVertices(new THREE.IcosahedronGeometry(1, 0)); geo.computeVertexNormals(); geo.translate(0, 1.15, 0);
  const mesh = new THREE.InstancedMesh(geo, clay(0.64, 1), trees.length);
  const m = new THREE.Matrix4();
  trees.forEach(([x, z, r, hh], i) => { m.makeScale(r, hh, r); m.setPosition(x, 0, z); mesh.setMatrixAt(i, m); });
  mesh.castShadow = mesh.receiveShadow = true;
  city.add(mesh);
}
// roads (darker strips), split around Tashkent City
const roadSegs = []; // [cx, cz, w, d]
{
  const span = (lo, hi, cut0, cut1) => (hi <= cut0 || lo >= cut1) ? [[lo, hi]] : [[lo, cut0], [cut1, hi]].filter(([u, v]) => v - u > 5);
  for (let k = -9; k <= 10; k++) {
    const x = k * B + ROAD / 2 - B;
    const parts = (x > TC.x0 && x < TC.x1) ? span(-5800, 1800, TC.z0, TC.z1) : [[-5800, 1800]];
    for (const [u, v] of parts) roadSegs.push([x, (u + v) / 2, ROAD - 12, v - u]);
  }
  for (let k = -13; k <= 3; k++) {
    const z = k * B + ROAD / 2 - B;
    const parts = (z > TC.z0 && z < TC.z1) ? span(-3800, 3800, TC.x0, TC.x1) : [[-3800, 3800]];
    for (const [u, v] of parts) roadSegs.push([(u + v) / 2, z, v - u, ROAD - 12]);
  }
  // Tashkent City streets around the park
  roadSegs.push([0, -150, 1120, 30], [0, -640, 1120, 26], [-360, -395, 26, 490], [330, -395, 30, 490], [0, 200, 1120, 34], [-545, -340, 30, 1120], [545, -340, 30, 1120]);
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, clay(0.40, 1), roadSegs.length);
  const m = new THREE.Matrix4();
  roadSegs.forEach(([x, z, w, d], i) => { m.makeScale(w, 1, d); m.setPosition(x, 0.15, z); mesh.setMatrixAt(i, m); });
  mesh.receiveShadow = true; city.add(mesh);
}
// canal water ribbon + pond
{
  const pts = [], idx = [];
  for (let i = 0, x = -4000; x <= 4000; x += 20, i++) { const z = canalZ(x); pts.push(x, 0.3, z - 16, x, 0.3, z + 16); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals();
  const water = new THREE.MeshStandardMaterial({ color: 0x3d3c3a, roughness: 0.18, metalness: 0 });
  const canal = new THREE.Mesh(g, water); canal.receiveShadow = true; city.add(canal);
  // banks
  const bankMat = clay(0.7);
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48), water); pond.rotation.x = -Math.PI / 2; pond.scale.set(85, 53, 1); pond.position.set(PARK.x + 40, 0.3, PARK.z); city.add(pond);
  void bankMat;
}
// mosque: base + dome + two minarets
{
  const mat = clay(0.86);
  const base = new THREE.Mesh(new THREE.BoxGeometry(70, 16, 50), mat); base.position.set(MOSQUE.x, 8, MOSQUE.z);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 8, 32), mat); drum.position.set(MOSQUE.x, 20, MOSQUE.z);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(13.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat); dome.scale.y = 1.3; dome.position.set(MOSQUE.x, 24, MOSQUE.z);
  const yard = new THREE.Mesh(new THREE.BoxGeometry(140, 1, 120), clay(0.7)); yard.position.set(MOSQUE.x, 0.5, MOSQUE.z + 20);
  [base, drum, dome, yard].forEach(o => { o.castShadow = o.receiveShadow = true; city.add(o); });
  for (const s of [-1, 1]) {
    const mn = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 48, 16), mat); mn.position.set(MOSQUE.x + s * 48, 24, MOSQUE.z + 30);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 8), mat); cap.position.set(MOSQUE.x + s * 48, 49, MOSQUE.z + 30);
    [mn, cap].forEach(o => { o.castShadow = true; city.add(o); });
  }
}
// TV tower: three splayed legs, shaft, two pods, spire
{
  const mat = clay(0.84);
  const g = new THREE.Group(); g.position.set(TVT.x, 0, TVT.z); g.scale.setScalar(1.15);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 3, 110, 8), mat);
    const foot = V(Math.cos(a) * 34, 0, Math.sin(a) * 34), top = V(0, 100, 0);
    leg.position.copy(foot.clone().add(top).multiplyScalar(0.5));
    leg.quaternion.setFromUnitVectors(V(0, 1, 0), top.clone().sub(foot).normalize());
    g.add(leg);
  }
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5.5, 250, 16), mat); shaft.position.y = 125; g.add(shaft);
  const pod1 = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 10, 24), mat); pod1.position.y = 100; g.add(pod1);
  const pod2 = new THREE.Mesh(new THREE.SphereGeometry(12, 24, 16), mat); pod2.scale.y = 0.75; pod2.position.y = 225; g.add(pod2);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 2.6, 125, 8), mat); spire.position.y = 312; g.add(spire);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  city.add(g);
}

// ===================================================================
// HELICOPTER SCENE (local to the helicopter; door faces -Z, forward +X, floor y=0, sill edge z=0)
// ===================================================================
const heliScene = new THREE.Scene();
const heli = new THREE.Group(); heliScene.add(heli);
const sunH = new THREE.DirectionalLight(SUN_COL, 3.2);
sunH.castShadow = true; sunH.shadow.mapSize.set(1024, 1024);
sunH.shadow.bias = -0.0003; sunH.shadow.normalBias = 0.01;
const shc = sunH.shadow.camera; shc.left = -2.5; shc.right = 2.5; shc.top = 2.5; shc.bottom = -2.5; shc.near = 0.1; shc.far = 20;
heliScene.add(sunH, sunH.target);
heliScene.add(new THREE.HemisphereLight(new THREE.Color(0.72, 0.80, 0.98), new THREE.Color(0.62, 0.57, 0.52), 1.1));

const mBody = clay(0.62, 0.7), mDark = clay(0.30, 0.8), mFloor = clay(0.40, 0.95), mMetal = clay(0.70, 0.45);
const mPants = clay(0.36, 1), mBoot = clay(0.26, 0.7), mSole = clay(0.10, 0.9), mJacket = clay(0.30, 1);
let CUR = null;
function part(geo, mat, x, y, z, parent = CUR || heli) { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; }
const rbox = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 3, r);
function rod(a, b, r, mat, r2 = r) {
  const len = a.distanceTo(b);
  const o = part(new THREE.CylinderGeometry(r2, r, len, 16), mat, 0, 0, 0);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}

// cabin floor with ribs
part(rbox(3.2, 0.06, 1.7, 0.01), mFloor, 0, -0.03, 0.85);
for (let z = 0.08; z < 1.6; z += 0.07) part(new THREE.BoxGeometry(2.6, 0.008, 0.02), mDark, 0, 0.004, z);
// sill / threshold trim
part(rbox(1.5, 0.05, 0.09, 0.02), mMetal, 0.3, 0.0, 0.025);
// belly skin under the door
part(rbox(3.4, 0.62, 0.06, 0.02), mBody, 0, -0.33, 0.0);
part(rbox(3.4, 0.08, 0.22, 0.03), mBody, 0, -0.66, 0.08);
// door posts (rear post at x=-0.42 is on the right of the view)
const OPEN0 = -1.05, OPEN1 = 0.44, TOPY = 1.32;
part(rbox(0.12, 1.5, 0.16, 0.035), mBody, OPEN0 - 0.06, 0.70, 0.05);
part(rbox(0.12, 1.5, 0.16, 0.035), mBody, OPEN1 + 0.06, 0.70, 0.05);
part(rbox(OPEN1 - OPEN0 + 0.24, 0.14, 0.16, 0.035), mBody, (OPEN0 + OPEN1) / 2, TOPY + 0.05, 0.05);
// rubber seal strip on the rear post
part(rbox(0.025, 1.3, 0.05, 0.01), mDark, OPEN1 - 0.005, 0.66, -0.02);
// fuselage walls beyond the posts
part(rbox(1.6, 2.1, 0.08, 0.02), mBody, OPEN0 - 0.92, 0.42, 0.04);
part(rbox(1.6, 2.1, 0.08, 0.02), mBody, OPEN1 + 0.92, 0.42, 0.04);
// inner wall panel behind the rear post (cabin side)
part(rbox(0.06, 1.3, 0.9, 0.02), clay(0.5, 0.95), OPEN1 + 0.15, 0.66, 0.55);
// rivets along the rear post and the belly seam
{
  const rg = new THREE.SphereGeometry(0.006, 8, 6);
  for (let y = -0.1; y < 1.3; y += 0.06) part(rg, mMetal, OPEN1 + 0.12, y, -0.03);
  for (let x = -1.5; x < 1.6; x += 0.06) part(rg, mMetal, x, -0.02, -0.032);
  for (let x = -1.5; x < 1.6; x += 0.06) part(rg, mMetal, x, -0.6, -0.032);
}
// sliding-door rail above the opening (outside) and the open door slid back
rod(V(-2.0, TOPY + 0.17, -0.07), V(1.2, TOPY + 0.17, -0.07), 0.018, mMetal);
{
  const door = new THREE.Group(); door.position.set(OPEN0 - 0.85, 0.62, -0.11); heli.add(door);
  part(rbox(1.45, 1.45, 0.05, 0.03), mBody, 0, 0, 0, door);
  part(rbox(0.9, 0.62, 0.02, 0.05), mDark, 0.05, 0.25, -0.02, door); // window
  part(rbox(0.16, 0.03, 0.03, 0.01), mMetal, 0.6, -0.08, -0.04, door); // handle
}
// grab handle on the rear post (inside)
{
  const path = new THREE.CatmullRomCurve3([V(OPEN1 + 0.04, 0.45, 0.13), V(OPEN1 - 0.03, 0.48, 0.17), V(OPEN1 - 0.03, 0.82, 0.17), V(OPEN1 + 0.04, 0.85, 0.13)]);
  part(new THREE.TubeGeometry(path, 32, 0.014, 8), mDark, 0, 0, 0);
}
// boarding step ("poroq") under the door, outside, with tread grooves and struts
const STEP_Y = -0.46;
part(rbox(1.15, 0.045, 0.36, 0.015), mMetal, -0.05, STEP_Y, -0.24);
for (let x = -0.57; x <= 0.47; x += 0.045) part(new THREE.BoxGeometry(0.012, 0.006, 0.3), mDark, x, STEP_Y + 0.024, -0.24);
for (const sx of [-0.55, 0.45]) {
  rod(V(sx, STEP_Y - 0.02, -0.38), V(sx, -0.70, -0.02), 0.016, mMetal);
  part(rbox(0.06, 0.04, 0.16, 0.01), mMetal, sx, STEP_Y - 0.03, -0.1);
  part(rbox(0.08, 0.1, 0.03, 0.01), mMetal, sx, -0.68, -0.035);
}

// ---------- passenger legs (winter: puffy long trousers, insulated boots) ----------
function limb(a, b, r0, r1, mat) {
  rod(a, b, r0, mat, r1);
  part(new THREE.SphereGeometry(r1, 16, 12), mat, b.x, b.y, b.z);
}
function boot(ankle, knee, twist) {
  const g = new THREE.Group(); g.position.copy(ankle);
  g.quaternion.setFromUnitVectors(V(0, 1, 0), knee.clone().sub(ankle).normalize());
  g.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), twist));
  g.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.35)); (CUR || heli).add(g);
  part(new THREE.CylinderGeometry(0.08, 0.082, 0.16, 20), mBoot, 0, -0.05, 0, g);              // shaft
  part(rbox(0.135, 0.12, 0.31, 0.05), mBoot, 0, -0.11, -0.08, g);                                 // foot (toe towards -z)
  part(rbox(0.145, 0.04, 0.33, 0.015), mSole, 0, -0.185, -0.08, g);                               // sole
  part(new THREE.TorusGeometry(0.07, 0.012, 8, 24), mDark, 0, 0.04, 0, g).rotation.x = Math.PI / 2; // collar
  for (let i = 0; i < 4; i++) part(new THREE.BoxGeometry(0.07, 0.012, 0.012), mDark, 0, -0.06 - i * 0.03, -0.2, g); // laces
  return g;
}
const legs = [
  { hip: V(0.15, 0.13, 0.30), knee: V(0.20, 0.18, -0.12), ank: V(0.27, 0.02, -0.66) },
  { hip: V(-0.13, 0.13, 0.30), knee: V(-0.18, 0.19, -0.10), ank: V(-0.27, 0.08, -0.62) },
];
const legPivots = [];
for (const L of legs) {
  const pivot = new THREE.Group(); pivot.position.copy(L.hip); pivot.rotation.order = 'YXZ'; heli.add(pivot); legPivots.push(pivot);
  const inner = new THREE.Group(); inner.position.copy(L.hip).negate(); pivot.add(inner); CUR = inner;
  limb(L.hip, L.knee, 0.095, 0.085, mPants);
  part(new THREE.SphereGeometry(0.1, 16, 12), mPants, L.hip.x, L.hip.y, L.hip.z);
  limb(L.knee, L.ank.clone().lerp(L.knee, 0.12), 0.082, 0.078, mPants);
  
  // fabric folds at the knee
  { const dir = L.ank.clone().sub(L.knee).normalize();
    for (let i = 0; i < 3; i++) { const p = L.knee.clone().addScaledVector(dir, 0.09 + i * 0.07); const f = part(new THREE.TorusGeometry(0.083, 0.009, 6, 24), mPants, p.x, p.y, p.z); f.quaternion.setFromUnitVectors(V(0, 0, 1), dir); } }
  boot(L.ank, L.knee, L.ank.x > 0 ? -0.35 : 0.3);
  CUR = null;
}
// jacket hem / lap visible when looking straight down


{ const belly = part(new THREE.SphereGeometry(1, 32, 20), mJacket, 0.01, 0.13, 0.46); belly.scale.set(0.21, 0.1, 0.14); }
// ---------- camera (child of the helicopter) ----------
const camera = new THREE.PerspectiveCamera(82, W / H, 0.03, 60);
camera.rotation.order = 'YXZ';
heli.add(camera);
const EYE = V(0.01, 0.84, 0.44);

// ===================================================================
// MOTION
// ===================================================================
const SPEED = 30, ALT = 260, X0 = -230;
const heading = t => 30 * D * smoother(seg(t, 3.0, 10.2));
const bank = t => -19 * D * (smoother(seg(t, 2.6, 4.6)) - smoother(seg(t, 8.4, 10.8)));
// air pocket: a short drop around 6.3 s
const bumpU = t => { const u = seg(t, 2.3, 3.1); return Math.sin(Math.PI * u) * Math.exp(-2.5 * u); };
function heliPos(t) {
  // integrate the heading (deterministic)
  let x = X0, z = 0; const steps = Math.ceil(t * 120), dt = t / Math.max(1, steps);
  for (let i = 0; i < steps; i++) { const h = heading((i + 0.5) * dt); x += Math.cos(h) * SPEED * dt; z -= Math.sin(h) * SPEED * dt; }
  return V(x, ALT + 3 * Math.sin(t * 0.7) - 2.2 * bumpU(t), z);
}
// smooth deterministic noise (sum of incommensurate sines)
const nz = (t, s) => (Math.sin(t * 1.13 + s * 7.1) * 0.5 + Math.sin(t * 2.71 + s * 3.3) * 0.3 + Math.sin(t * 4.37 + s * 1.7) * 0.2);
// head "looks": [start time, duration, yaw (right +), pitch (up +), lean]  — an excited passenger looking around
const LOOKS = [
  // dynamic opening
  [0.00, 0.01, -12, -30, 0.2],
  [0.05, 0.75, 3, -52, 0.6],      // quick excited look down past the feet
  [1.15, 0.70, 24, -16, 0.1],     // whip up to the skyline on the right
  [2.30, 0.45, 18, -26, 0.25],    // jolt of the air pocket
  // then one long smooth shot
  [3.00, 4.80, 32, -11, 0.0],     // slow glide along the skyline (TV tower)
  [7.80, 4.40, 14, -24, 0.1],     // slowly settle down onto the city
];
const overshoot = u => smoother(clamp(u * 1.18)) + 0.075 * Math.pow(Math.sin(Math.PI * clamp((u - 0.5) / 0.5)), 2);
let TAKE = null;

function takeAt(t) {
  const s = TAKE; let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m][0] <= t) lo = m; else hi = m; }
  const a = s[lo], b = s[hi]; const u = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0])) : 0;
  return [lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
}
function headAt(t) {
  if (TAKE) {
    // light smoothing over ~0.1 s to remove finger steps
    let y = 0, p = 0; const K = 7;
    for (let k = 0; k < K; k++) { const [yy, pp] = takeAt(clamp(t + (k - (K - 1) / 2) * 0.015, 0, TOTAL)); y += yy / K; p += pp / K; }
    const lean = clamp((-p - 30) / 35);
    p += 0.4 * Math.sin(t * 2 * Math.PI * 0.32) - 6 * bumpU(t);
    return [y * D, p * D, 0.6 * nz(t * 0.8, 3) * D, lean];
  }
  let y = LOOKS[0][2], p = LOOKS[0][3], l = LOOKS[0][4];
  for (let i = 1; i < LOOKS.length; i++) {
    const [ts, dur, ty, tp, tl] = LOOKS[i], [, , py, pp, pl] = LOOKS[i - 1];
    const sm = dur > 1.5;
    const u = sm ? smoother(seg(t, ts, ts + dur)) : overshoot(seg(t, ts, ts + dur));
    y += (ty - py) * u; p += (tp - pp) * u; l += (tl - pl) * smoother(seg(t, ts, ts + dur * 1.2));
  }
  const live = lerp(1, 0.3, smoother(seg(t, 2.6, 3.6)));   // calm after the opening
  y += live * (2.0 * nz(t, 1) + 0.5 * nz(t * 3.1, 4));
  p += live * (1.4 * nz(t, 2) + 0.4 * nz(t * 3.3, 5)) + 0.5 * Math.sin(t * 2 * Math.PI * 0.32);
  const r = live * (1.8 * nz(t * 0.8, 3) + 0.4 * nz(t * 2.9, 6));
  p += -6 * bumpU(t);
  return [y * D, p * D, r * D, l];
}
function vib(t) {
  // rotor buzz (small) + body sway
  const a = 0.07 * D * (Math.sin(t * 2 * Math.PI * 10.7) + 0.6 * Math.sin(t * 2 * Math.PI * 13.3 + 1.1));
  const s = 0.5 * D;
  return [a + s * (Math.sin(t * 1.9) * 0.6 + Math.sin(t * 3.7 + 2) * 0.4), a * 0.8 + s * (Math.sin(t * 2.3 + 1) * 0.6 + Math.sin(t * 4.1) * 0.3), s * 0.6 * Math.sin(t * 1.3 + 0.5)];
}
// legs: dangling, swinging with excitement, two little kicks
const kick = (t, t0) => { const u = seg(t, t0, t0 + 0.7); return Math.sin(Math.PI * u) * Math.exp(-2 * u); };
function legAt(t, i) {
  const ph = i * 2.1;
  const swing = 3 * Math.sin(t * 2 * Math.PI * 0.75 + ph) * (0.6 + 0.4 * Math.sin(t * 0.5 + i));
  const lift = -swing * 0.6 + 2 * nz(t, 10 + i) + 10 * kick(t, i ? 0.35 : 0.5) + 4 * bumpU(t);
  const spread = 3 * nz(t * 0.7, 20 + i) * (i ? -1 : 1);
  return [lift * D, spread * D];
}

function applyState(t) {
  heli.position.copy(heliPos(t));
  heli.rotation.order = 'YZX';
  heli.rotation.set(bank(t), heading(t), (-3 + 2.5 * bumpU(t)) * D);
  const [yaw, pitch, roll, lean] = headAt(t);
  const [vy, vp, vr] = vib(t);
  // lean forward/out when looking down, a little to the side with the yaw; breathing bob
  camera.position.copy(EYE).add(V(0.10 * Math.sin(yaw) + 0.01 * nz(t, 7), -0.10 * lean + 0.008 * Math.sin(t * 2 * Math.PI * 0.42) - 0.03 * bumpU(t), -0.20 * lean + 0.01 * nz(t, 8)));
  camera.rotation.set(pitch + vp, -yaw + vy, -0.35 * bank(t) + vr + roll);
  legPivots.forEach((pv, i) => { const [l, s] = legAt(t, i); pv.rotation.set(l, s, 0); });
  heliScene.updateMatrixWorld(true);
}

function setLights(k, n) {
  // jitter the sun a little for soft shadows
  const j = n > 1 ? 0.010 : 0;
  const a = k * 2.39996, r = Math.sqrt((k + 0.5) / n);
  const dir = SUN_DIR.clone().add(V(Math.cos(a) * r * j, Math.sin(a) * r * j * 0.6, Math.sin(a) * r * j)).normalize();
  // city sun: shadow box centred on the ground ahead of the camera
  const cp = new THREE.Vector3(); camera.getWorldPosition(cp);
  const fw = new THREE.Vector3(); camera.getWorldDirection(fw); fw.y = 0; fw.normalize();
  const c = V(cp.x, 0, cp.z).addScaledVector(fw, 900);
  sunC.target.position.copy(c); sunC.position.copy(c).addScaledVector(dir, 4000);
  sunC.target.updateMatrixWorld(); sunC.updateMatrixWorld();
  // heli sun
  sunH.target.position.copy(heli.position); sunH.position.copy(heli.position).addScaledVector(dir, 8);
  sunH.target.updateMatrixWorld(); sunH.updateMatrixWorld();
}


// ---------- live virtual camera: phone motion ----------
const $ = id => document.getElementById(id);
const ui = { st: $('st'), rec: $('rec'), play: $('play'), bar: $('bar'), msg: $('msg'), cnt: $('cnt'), go: $('go'), copy: $('copy'), save: $('save') };
const BASE_YAW = 12, BASE_PITCH = -24;
let yawD = BASE_YAW, pitchD = BASE_PITCH, gyroOn = false, q0 = null;
const qDev = new THREE.Quaternion(), euler = new THREE.Euler(), q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), zee = V(0, 0, 1), q2 = new THREE.Quaternion();
function devQuat(e) {
  const a = (e.alpha || 0) * D, b = (e.beta || 0) * D, g = (e.gamma || 0) * D;
  const orient = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D;
  euler.set(b, a, -g, 'YXZ'); qDev.setFromEuler(euler); qDev.multiply(q1); qDev.multiply(q2.setFromAxisAngle(zee, -orient));
  return qDev.clone();
}
const eu = new THREE.Euler(0, 0, 0, 'YXZ');
function onOri(e) {
  if (e.alpha == null) return;
  const q = devQuat(e);
  if (!q0) q0 = q.clone();
  const rel = q0.clone().invert().multiply(q);
  eu.setFromQuaternion(rel, 'YXZ');
  yawD = clamp(BASE_YAW - eu.y / D, -80, 85); pitchD = clamp(BASE_PITCH + eu.x / D, -85, 30);
}
ui.go.onclick = async () => {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') { ui.msg.textContent = 'Ruxsat berilmadi. Sozlamalarda Motion & Orientation ruxsatini yoqing.'; return; }
    }
    addEventListener('deviceorientation', onOri); gyroOn = true; q0 = null;
    ui.go.hidden = true; ui.rec.disabled = false;
    ui.msg.textContent = 'Telefonni boshingiz kabi bur. "Markaz" uchun telefonni tik ushlang, keyin Yozishni bosing.';
    setTimeout(() => { if (yawD === BASE_YAW && pitchD === BASE_PITCH) ui.msg.textContent = 'Giroskop javob bermayapti. Barmoq bilan ham boshqarsa bo\'ladi.'; }, 2500);
  } catch (err) { ui.msg.textContent = 'Giroskop xatosi: ' + (err && err.message || err); }
};
// finger fallback
let drag = null;
glCanvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; glCanvas.setPointerCapture(e.pointerId); });
glCanvas.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id || gyroOn) return; yawD = clamp(yawD - (e.clientX - drag.x) * 0.16, -80, 85); pitchD = clamp(pitchD + (e.clientY - drag.y) * 0.16, -85, 30); drag.x = e.clientX; drag.y = e.clientY; });
glCanvas.addEventListener('pointerup', () => drag = null); glCanvas.addEventListener('pointercancel', () => drag = null);

let sy = yawD, sp = pitchD;
function liveState(t, yd, pd) {
  heli.position.copy(heliPos(t));
  heli.rotation.order = 'YZX';
  heli.rotation.set(bank(t), heading(t), (-3 + 2.5 * bumpU(t)) * D);
  const [vy, vp, vr] = vib(t);
  const yaw = yd * D, pitch = (pd - 6 * bumpU(t)) * D;
  const lean = clamp((-pd - 30) / 35);
  camera.position.copy(EYE).add(V(0.10 * Math.sin(yaw), -0.10 * lean - 0.03 * bumpU(t), -0.20 * lean));
  camera.rotation.set(pitch + vp, -yaw + vy, -0.35 * bank(t) + vr);
  legPivots.forEach((pv, i) => { const [l, s] = legAt(t, i); pv.rotation.set(l, s, 0); });
  heliScene.updateMatrixWorld(true);
}
let mode = 'free', t0 = performance.now(), recT0 = 0, samples = [], lastTake = null, countdown = 0;
function fit() { const vw = innerWidth, vh = innerHeight; let h = vh, w = h * 9 / 16; if (w > vw) { w = vw; h = w * 16 / 9; } renderer.setSize(Math.round(w), Math.round(h)); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', fit); fit();
function sampleAt(s, t) { let i = 0; while (i < s.length - 2 && s[i + 1][0] < t) i++; const a = s[i], b = s[i + 1] || a; const u = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0])) : 0; return [t, lerp(a[1], b[1], u), lerp(a[2], b[2], u)]; }
function frame(now) {
  requestAnimationFrame(frame);
  let t = 0;
  if (mode === 'count') { const left = 3 - (now - countdown) / 1000; ui.cnt.textContent = Math.ceil(left); ui.cnt.hidden = false; if (left <= 0) { ui.cnt.hidden = true; mode = 'rec'; recT0 = now; samples = []; } }
  if (mode === 'rec' || mode === 'play') { t = (now - recT0) / 1000; if (t >= TOTAL) { t = TOTAL; if (mode === 'rec') finishRec(); else { mode = 'free'; ui.st.textContent = 'Erkin rejim'; } } }
  else if (mode === 'free') t = ((now - t0) / 1000) % TOTAL;
  ui.bar.style.width = (mode === 'rec' || mode === 'play' ? t / TOTAL * 100 : 0) + '%';
  let yd, pd;
  if (mode === 'play' && lastTake) { const s = sampleAt(lastTake, t); yd = s[1]; pd = s[2]; }
  else { const k = gyroOn ? 0.5 : 0.25; sy += (yawD - sy) * k; sp += (pitchD - sp) * k; yd = sy; pd = sp; if (mode === 'rec') samples.push([+t.toFixed(4), +yd.toFixed(3), +pd.toFixed(3)]); }
  liveState(t, yd, pd); setLights(0, 1);
  camera.near = 4; camera.far = 9500; camera.updateProjectionMatrix(); renderer.autoClear = true; renderer.render(city, camera);
  renderer.autoClear = false; renderer.clearDepth(); camera.near = 0.03; camera.far = 60; camera.updateProjectionMatrix(); renderer.render(heliScene, camera); renderer.autoClear = true;
}
function takeText() { return JSON.stringify({ heli_take: 1, samples: lastTake }); }
function finishRec() {
  mode = 'free'; t0 = performance.now(); lastTake = samples.slice();
  ui.play.disabled = false; ui.rec.disabled = false; ui.copy.hidden = false; ui.save.hidden = false; ui.st.textContent = 'Yozildi';
  ui.msg.textContent = 'Tayyor. "Faylni saqlash" yoki "Nusxa olish"ni bosing va Claude\'ga yuboring.';
  saveDb();
}
let db = null;
(async () => { try { db = await window.claude?.use?.('db'); } catch (e) { db = null; } })();
async function saveDb() {
  if (!db) return;
  ui.msg.textContent = 'Saqlanmoqda...';
  try { const id = 'take_' + Date.now(); await db.doc('takes/' + id).set({ createdAt: Date.now(), gyro: gyroOn, total: TOTAL, samples: JSON.stringify(lastTake) }); ui.msg.textContent = 'Saqlandi ✓ Claude\'ga "tayyor" deb yozing.'; }
  catch (e) { ui.msg.textContent = 'Saqlashda xato: ' + (e && (e.code || e.message) || e); }
}
ui.save.onclick = () => { const b = new Blob([takeText()], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'heli_take_' + Date.now() + '.json'; document.body.appendChild(a); a.click(); a.remove(); };
ui.copy.onclick = async () => { try { await navigator.clipboard.writeText(takeText()); ui.msg.textContent = 'Nusxa olindi. Endi Claude bilan chatga joylang (paste).'; } catch (e) { ui.msg.textContent = 'Nusxa bo\'lmadi, "Faylni saqlash"ni ishlating.'; } };
ui.rec.onclick = () => { if (mode === 'rec' || mode === 'count') return; q0 = null; ui.rec.disabled = true; ui.play.disabled = true; ui.st.textContent = 'Yozish...'; mode = 'count'; countdown = performance.now(); };
ui.play.onclick = () => { if (!lastTake || mode === 'rec' || mode === 'count') return; mode = 'play'; recT0 = performance.now(); ui.st.textContent = 'Ko\'rish'; };
requestAnimationFrame(frame);
