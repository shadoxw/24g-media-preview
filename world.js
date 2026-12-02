/* ============================================================
   24G MEDIA — THE WORLD: SHEIKH ZAYED ROAD, AT NIGHT
   A drive up Dubai's spine in three.js. Eight lanes under twin-arm
   median lamps, palms along the kerbs, tail lights pulling away and
   headlights coming on, the Metro running on its viaduct, towers
   with red aviation lights — and the landmarks you pass on the way
   Downtown: Cayan Tower, Museum of the Future, Emirates Towers, the
   Dubai Frame, the Burj Al Arab glowing on the coast. 24G's own
   faces work the roadside. A gantry announces Downtown; the road
   ends at the Burj Khalifa, whose LED facade wakes up and scans the
   real 24G logo up the tower as the page finishes.

   Scroll drives the camera through one room per home-page section
   (pin-proof boundary ramps — the ORBIT method). Velocity banks the
   camera, smears the traffic and splits the colour. Interior pages
   open on their own room of the
   same city (body[data-room]): one framed landmark, drifting, that
   dollies as the page is read. Anything bright steps out from behind
   the page's type. The DOM page stands alone: no WebGL → city.js.
   Reads window.__site {scroll, velocity}. Writes html.is-3d.
   ============================================================ */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RGBShiftShader } from 'three/addons/shaders/RGBShiftShader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

window.__worldClaimed = true;                 // city.js waits for this before drawing in 2D
let worldCanvas = document.getElementById('world');
/* on a slow first visit the 2D city may already hold the canvas: stop it
   and take a fresh one, so the 3D world still arrives */
if (worldCanvas && window.__city && window.__city.stop) {
  window.__city.stop();
  const fresh = worldCanvas.cloneNode(false);
  fresh.removeAttribute('style');
  worldCanvas.replaceWith(fresh);
  worldCanvas = fresh;
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const desktop = matchMedia('(min-width: 900px)').matches;
const PAGE = (document.body && document.body.getAttribute('data-room')) || 'home';
const HOME = PAGE === 'home';

function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (e) { return false; }
}
function fallback(reason) {
  window.__worldClaimed = false;
  window.__worldErr = reason || 'no-webgl';
  document.documentElement.classList.remove('is-3d');
  if (typeof window.__city2D === 'function') window.__city2D();
  document.dispatchEvent(new Event('world:failed'));          // the page curtain stops waiting for us
}

if (!worldCanvas || !webglOK()) fallback('no-webgl');
else {
  try { boot(); } catch (e) { fallback(String(e)); }
}

function boot() {
  const html = document.documentElement;
  let dead = false;

  /* ---------- renderer, scene, camera ---------- */
  const useComposer = desktop && !reduced && (devicePixelRatio || 1) <= 2;
  const renderer = new THREE.WebGLRenderer({
    canvas: worldCanvas, antialias: true, alpha: false, powerPreference: 'high-performance',
  });
  /* integrated GPUs start one rung down the quality ladder, so the
     governor never has to visibly pull the look away mid-view */
  let gpu = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } catch (e) { /* renderer string hidden */ }
  const weak = /Intel|Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Basic Render/i.test(gpu);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, weak ? 1 : 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.debug.checkShaderErrors = false;      // production: no per-program compile logging

  const VOID = new THREE.Color('#0A0A0B');
  const HAZE = new THREE.Color('#15100E');       // desert dust over the city glow
  const scene = new THREE.Scene();
  scene.background = VOID.clone();
  scene.fog = new THREE.Fog(HAZE.clone(), 40, 260);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 2600);

  worldCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dead = true;
    html.classList.remove('is-3d');
    worldCanvas.style.opacity = '0';
  });

  let seed = 20240824;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const dummy = new THREE.Object3D();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  /* ---------- shared shader parts (colours are LINEAR; three finishes them) ---------- */
  const END = '  #include <tonemapping_fragment>\n  #include <colorspace_fragment>';
  const HASH = 'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }';
  const fogU = (near, far) => ({ uFog: { value: HAZE.clone() }, uNear: { value: near }, uFar: { value: far } });
  const VS_WORLD = [
    'attribute float aSeed;',
    'varying vec3 vW; varying vec3 vN; varying float vD; varying float vS;',
    'void main(){',
    '  #ifdef USE_INSTANCING',
    '    mat4 im = instanceMatrix;',
    '  #else',
    '    mat4 im = mat4(1.0);',
    '  #endif',
    '  vec4 wp = modelMatrix * im * vec4(position, 1.0);',
    '  vW = wp.xyz;',
    '  vN = normalize(mat3(modelMatrix) * mat3(im) * normal);',
    '  vec4 mv = viewMatrix * wp;',
    '  vD = -mv.z; vS = aSeed;',
    '  gl_Position = projectionMatrix * mv;',
    '}',
  ].join('\n');

  /* ---------- the type mask: the page's text is measured to viewport CSS
     px and uploaded each frame (uView = pixel ratio, height). Small bright
     things dissolve behind words; buildings and landmarks dim softly
     (a floor), so a room never loses its landmark ---------- */
  const TR_MAX = 20;
  const typeU = {
    uTR: { value: Array.from({ length: TR_MAX }, () => new THREE.Vector4()) },
    uTRn: { value: 0 },
    uView: { value: new THREE.Vector2(1, 1) },
  };
  const MASK = [
    'uniform vec4 uTR[' + TR_MAX + ']; uniform float uTRn; uniform vec2 uView;',
    'float typeMask(){',
    '  vec2 p = vec2(gl_FragCoord.x / uView.x, uView.y - gl_FragCoord.y / uView.x);',
    '  float m = 1.0;',
    '  for (int i = 0; i < ' + TR_MAX + '; i++) {',
    '    if (float(i) >= uTRn) break;',
    '    vec2 d = max(uTR[i].xy - p, p - uTR[i].zw);',
    '    m = min(m, smoothstep(0.0, 26.0, max(d.x, d.y)));',
    '  }',
    '  return m;',
    '}',
  ].join('\n');
  /* three's built-in materials: floor 0 dissolves, a floor > 0 dims */
  const masked = (mat, floor) => {
    const f = (floor || 0).toFixed(2);
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, typeU);
      sh.fragmentShader = MASK + '\n' + sh.fragmentShader.replace(
        '#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb *= mix(' + f + ', 1.0, typeMask());');
    };
    mat.customProgramCacheKey = () => 'typemask-' + f;
    return mat;
  };

  /* lit-window facades for every tower in the city */
  const FS_FACADE = [
    MASK,
    'uniform float uTime, uNear, uFar, uWin, uLit; uniform vec3 uFog, uTint;',
    'varying vec3 vW; varying vec3 vN; varying float vD; varying float vS;',
    HASH,
    'void main(){',
    '  float side = abs(vN.y) > 0.5 ? 0.5 : (abs(vN.x) > 0.5 ? 1.0 : 0.78);',
    '  vec3 col = uTint * side;',
    '  if (abs(vN.y) < 0.5) {',
    '    vec2 uv = abs(vN.x) > 0.5 ? vW.zy : vW.xy;',
    '    vec2 g = uv / vec2(1.25, 1.75);',
    '    vec2 cell = floor(g); vec2 f = fract(g);',
    '    float win = step(0.22, f.x) * step(f.x, 0.7) * step(0.3, f.y) * step(f.y, 0.68);',
    '    float h = hash(cell + vS * 37.0);',
    '    float lit = step(uLit, h);',
    '    float flick = 0.8 + 0.2 * sin(uTime * (0.4 + h * 1.8) + h * 40.0);',
    '    vec3 tone = mix(vec3(0.5, 0.56, 0.75), vec3(1.0, 0.62, 0.36), step(0.9, h));',
    '    col += tone * win * lit * flick * uWin;',
    '  }',
    '  col *= mix(0.32, 1.0, typeMask());',
    '  gl_FragColor = vec4(mix(col, uFog, smoothstep(uNear, uFar, vD)), 1.0);',
    END,
    '}',
  ].join('\n');
  const facades = [];
  const facade = (o) => {
    o = o || {};
    const m = new THREE.ShaderMaterial({
      uniforms: Object.assign({
        uTime: { value: 0 },
        uTint: { value: new THREE.Color(o.tint || '#0E0F13') },
        uWin: { value: o.win === undefined ? 0.075 : o.win },
        uLit: { value: o.lit === undefined ? 0.76 : o.lit },
      }, fogU(o.near || 40, o.far || 260), typeU),
      vertexShader: VS_WORLD,
      fragmentShader: FS_FACADE,
    });
    m.userData.win = m.uniforms.uWin.value;               // the finale dims the city from here
    facades.push(m);
    return m;
  };
  const flat = (hex, extra) => new THREE.MeshBasicMaterial(Object.assign({ color: new THREE.Color(hex), fog: true }, extra || {}));

  /* ---------- LED face + sign textures (zero downloads; redrawn once fonts land) ---------- */
  const DISPLAY = '"Archivo", "Arial Black", sans-serif';
  const BODY = '"Instrument Sans", "Helvetica Neue", Arial, sans-serif';
  const MONO = '"IBM Plex Mono", ui-monospace, monospace';
  const scan = (g, w, h, a) => { g.fillStyle = 'rgba(0,0,0,' + a + ')'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5); };
  const pixelGrid = (g, w, h, step, a) => {
    g.fillStyle = 'rgba(0,0,0,' + a + ')';
    for (let x = 0; x < w; x += step) g.fillRect(x, 0, step * 0.22, h);
    for (let y = 0; y < h; y += step) g.fillRect(0, y, w, step * 0.22);
  };
  const DRAW = {
    hero: (g, w, h) => {
      g.fillStyle = '#0B0B0D'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#FFF6E8'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 ' + Math.round(h * 0.8) + 'px ' + DISPLAY;
      g.fillText('24G', w / 2, h * 0.55);
      g.fillStyle = '#E20613'; g.fillRect(w * 0.06, h * 0.88, w * 0.88, h * 0.018);
      pixelGrid(g, w, h, 10, 0.32);
    },
    mark: (g, w, h) => {
      g.fillStyle = '#E20613'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#FFF6E8'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 ' + Math.round(h * 0.62) + 'px ' + DISPLAY;
      g.fillText('24G', w / 2, h * 0.55);
      scan(g, w, h, 0.18);
    },
    avail: (g, w, h) => {
      g.fillStyle = '#0C0C0E'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#FFF6E8'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.font = '900 ' + Math.round(h * 0.23) + 'px ' + DISPLAY;
      g.fillText('THIS SPACE', w * 0.07, h * 0.43);
      g.fillText('IS AVAILABLE', w * 0.07, h * 0.7);
      g.fillStyle = '#E20613'; g.font = '600 ' + Math.round(h * 0.075) + 'px ' + MONO;
      g.fillText('24GMEDIA.AE', w * 0.07, h * 0.88);
      scan(g, w, h, 0.22);
    },
    end: (g, w, h) => {
      g.fillStyle = '#E20613'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#FFF6E8'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 ' + Math.round(h * 0.3) + 'px ' + DISPLAY;
      g.fillText('WORTH', w / 2, h * 0.36);
      g.fillText('SEEING.', w / 2, h * 0.68);
      scan(g, w, h, 0.18);
    },
    sign: (g, w, h) => {                                    // the Downtown gantry
      g.fillStyle = '#163F8E'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#F4F4F2'; g.lineWidth = h * 0.022;
      g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1);
      g.fillStyle = '#F4F4F2';
      const ax = w * 0.11, top = h * 0.2, bot = h * 0.76;   // straight-ahead arrow
      g.fillRect(ax - h * 0.035, top + h * 0.12, h * 0.07, bot - top - h * 0.12);
      g.beginPath(); g.moveTo(ax, top); g.lineTo(ax - h * 0.11, top + h * 0.16); g.lineTo(ax + h * 0.11, top + h * 0.16); g.closePath(); g.fill();
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.font = '600 ' + Math.round(h * 0.2) + 'px ' + BODY;
      g.fillText('Downtown Dubai', w * 0.2, h * 0.42);
      g.fillText('Burj Khalifa', w * 0.2, h * 0.68);
      g.font = '600 ' + Math.round(h * 0.085) + 'px ' + MONO;
      g.fillText('E 11 · SHEIKH ZAYED RD', w * 0.2, h * 0.86);
    },
  };
  const textures = {};
  const makeTex = (key, w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    DRAW[key](c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    textures[key] = { tex: t, canvas: c };
    return t;
  };
  const faceMat = (key, w, h, b) => new THREE.MeshBasicMaterial({
    map: makeTex(key, w, h), toneMapped: false, fog: true, color: new THREE.Color(b, b, b),
  });
  const mats = {
    hero: faceMat('hero', 2048, 1024, 1.0),
    mark: faceMat('mark', 1024, 512, 0.7),
    avail: faceMat('avail', 1024, 512, 0.75),
    end: faceMat('end', 1024, 512, 0.85),
    sign: faceMat('sign', 1024, 384, 0.9),
  };
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      Object.keys(textures).forEach((k) => {
        const { tex, canvas } = textures[k];
        DRAW[k](canvas.getContext('2d'), canvas.width, canvas.height);
        tex.needsUpdate = true;
      });
    });
  }
  const glowTex = (inner, outer) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    gr.addColorStop(0, inner); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  /* ---------- sky: desert haze over the glow of the city ---------- */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'varying vec3 vP;',
      'void main(){',
      '  float h = clamp(vP.y, -0.2, 1.0);',
      '  vec3 zenith = vec3(0.0016, 0.0019, 0.0032);',
      '  vec3 haze = vec3(0.016, 0.0095, 0.0065);',
      '  vec3 col = mix(haze, zenith, smoothstep(0.0, 0.32, h));',
      '  col += vec3(0.02, 0.008, 0.004) * exp(-abs(h) * 22.0);',
      '  gl_FragColor = vec4(col, 1.0);',
      END,
      '}',
    ].join('\n'),
  }));
  sky.renderOrder = -1;
  scene.add(sky);

  /* ---------- ground, the road, the median ---------- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), flat('#070708'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.05, -600);
  scene.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(34, 1040), flat('#0B0B0D'));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -480);
  scene.add(road);
  const kerbMat = flat('#2A2C33');
  [-16.2, 16.2].forEach((kx) => {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 1040), kerbMat);
    k.position.set(kx, 0.06, -480);
    scene.add(k);
  });
  const median = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1040), flat('#18191D'));
  median.position.set(0, 0.45, -480);
  scene.add(median);
  /* a line of red reflectors along the barrier — the brand's one line, receding */
  const reflect = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 1040), flat('#000000', { color: new THREE.Color(0.42, 0.012, 0.02), toneMapped: false }));
  reflect.position.set(0, 0.92, -480);
  scene.add(reflect);
  /* lane markings: four lanes each way */
  const LANES = [5.1, 8.7, 12.3, -5.1, -8.7, -12.3];
  const DASH_PER = 112;
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.02, 3), flat('#000000', { color: new THREE.Color(0.09, 0.09, 0.085) }), LANES.length * DASH_PER);
  let di = 0;
  LANES.forEach((lx) => {
    for (let i = 0; i < DASH_PER; i++) {
      dummy.position.set(lx, 0.02, 30 - i * 9.2);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dashes.setMatrixAt(di++, dummy.matrix);
    }
  });
  scene.add(dashes);

  /* ---------- the city: instanced towers with procedural windows ---------- */
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  towerGeo.translate(0, 0.5, 0);
  const towerMat = facade();
  const towerList = [];
  const MAX_T = desktop ? 230 : 120;
  const towers = new THREE.InstancedMesh(towerGeo, towerMat, MAX_T);
  const seeds = new Float32Array(MAX_T);
  const BX = 46, BZ = -640;                                   // the Burj Khalifa
  const lots = [                                              // landmark lots stay clear
    { x0: 26, x1: 60, z0: -92, z1: 22 },                       // the hero unipole
    { x0: 26, x1: 90, z0: -240, z1: -40 },                     // Museum of the Future, and the road's view of it
    { x0: 26, x1: 80, z0: -315, z1: -245 },                    // Emirates Towers
    { x0: 26, x1: 150, z0: -385, z1: -240 },                   // Dubai Frame and its sightline
    { x0: -90, x1: -36, z0: -150, z1: -95 },                   // Cayan Tower
  ];
  const inLot = (x, z) => lots.some((l) => x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1);
  let made = 0;
  const addTower = (x, z, w, h, d) => {
    if (made >= MAX_T) return;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    towers.setMatrixAt(made, dummy.matrix);
    seeds[made] = rnd();
    towerList.push({ x, z, w, h, d, side: Math.sign(x) });
    made++;
  };
  // two walls of towers along the road — the Sheikh Zayed Road look
  for (let i = 0; i < (desktop ? 190 : 96); i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const far = rnd() < 0.38;
    const z = 22 - rnd() * 495;
    const x = side * (far ? 62 + rnd() * 60 : 27 + rnd() * 24);
    const w = 7 + rnd() * 10, d = 7 + rnd() * 10;
    const h = far ? 50 + rnd() * rnd() * 130 : 18 + rnd() * rnd() * 150;
    if (!far && z > -20) continue;                            // a plaza around the hero camera
    if (inLot(x, z)) continue;
    addTower(x, z, w, h, d);
  }
  // Downtown: a cluster round the Burj, leaving the view from the road open
  const toRoad = Math.atan2(9 - BX, -393 - BZ);
  for (let i = 0; i < (desktop ? 34 : 18); i++) {
    const a = rnd() * Math.PI * 2;
    let da = Math.atan2(Math.sin(a - toRoad), Math.cos(a - toRoad));
    if (Math.abs(da) < 0.95) continue;
    const r = 62 + rnd() * 150;
    addTower(BX + Math.sin(a) * r, BZ + Math.cos(a) * r, 9 + rnd() * 12, 40 + rnd() * 140, 9 + rnd() * 12);
  }
  towers.count = made;
  towerGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  scene.add(towers);
  const occluders = [towers];                                 // what can stand between the lens and a 24G face

  /* spires and red aviation lights on the tall ones */
  const spireGeo = new THREE.ConeGeometry(1, 1, 6);
  spireGeo.translate(0, 0.5, 0);
  const spires = new THREE.InstancedMesh(spireGeo, flat('#26282E'), 40);
  let sp = 0;
  const avPos = [], avSeed = [];
  towerList.forEach((t) => {
    if (t.h > 70) { avPos.push(t.x, t.h + 0.6, t.z); avSeed.push(rnd()); }
    if (t.h > 95 && sp < 40 && rnd() < 0.3) {
      const sh = 14 + rnd() * 30;
      dummy.position.set(t.x, t.h, t.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1.3, sh, 1.3); dummy.updateMatrix();
      spires.setMatrixAt(sp++, dummy.matrix);
      avPos.push(t.x, t.h + sh + 0.5, t.z); avSeed.push(rnd());
    }
  });
  spires.count = sp;
  scene.add(spires);
  const avGeo = new THREE.BufferGeometry();
  avGeo.setAttribute('position', new THREE.Float32BufferAttribute(avPos, 3));
  avGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(avSeed, 1));
  const avU = { uTime: { value: 0 } };
  const aviation = new THREE.Points(avGeo, new THREE.ShaderMaterial({
    uniforms: Object.assign({}, avU, typeU), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: [
      'uniform float uTime; attribute float aSeed; varying float vA;',
      'void main(){',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  float on = step(0.45, fract(uTime * 0.55 + aSeed));',
      '  vA = (0.25 + 0.75 * on) * (1.0 - smoothstep(380.0, 1400.0, -mv.z));',
      '  gl_PointSize = clamp(260.0 / -mv.z, 1.6, 5.0);',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      MASK,
      'varying float vA;',
      'void main(){',
      '  float d = length(gl_PointCoord - 0.5);',
      '  if (d > 0.5) discard;',
      '  gl_FragColor = vec4(vec3(2.4, 0.08, 0.06), vA * smoothstep(0.5, 0.0, d) * typeMask());',
      END,
      '}',
    ].join('\n'),
  }));
  aviation.frustumCulled = false;
  scene.add(aviation);

  /* ---------- 24G's faces: on the towers and on roadside unipoles ---------- */
  const faces = [];
  const facePlane = new THREE.PlaneGeometry(1, 1);
  towerList.forEach((t, i) => {
    if (Math.abs(t.x) > 55 || i % 4 !== 1 || t.z > -150 || t.z < -470) return;   // the hero's view stays the unipole's
    const fw = Math.min(t.d * 0.85, 11), fh = fw * 0.5;
    const y = Math.min(t.h - fh * 0.8, 6 + (i % 3) * 8 + fh / 2);
    if (y < fh / 2 + 3) return;
    const m = new THREE.Mesh(facePlane, (i % 8 === 1) ? mats.avail : mats.mark);
    m.position.set(t.x - t.side * (t.w / 2 + 0.06), y, t.z);
    m.rotation.y = -t.side * Math.PI / 2;
    m.scale.set(fw, fh, 1);
    scene.add(m);
    faces.push(m);
  });
  const steel = new THREE.MeshStandardMaterial({ color: '#16171C', roughness: 0.6, metalness: 0.7 });
  const roadside = [];                                         // whole unipoles join the fade: face, steel and pole
  const unipole = (x, z, rotY, mat, w, poleH) => {
    const g = new THREE.Group();
    const fh = w / 2;
    const st = steel.clone();
    st.transparent = true;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, fh), mat);
    face.position.set(0, poleH + fh / 2, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, fh + 0.6, 0.5), st);
    back.position.set(0, poleH + fh / 2, -0.3);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, poleH, 14), st);
    pole.position.set(0, poleH / 2, -0.45);
    g.add(face, back, pole);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
    face.userData.rig = { st, parts: [back, pole] };
    roadside.push(face);
    return g;
  };
  /* the hero unipole: high in the free top-right band of the hero frame */
  const hero = new THREE.Group();
  const heroFace = new THREE.Mesh(new THREE.PlaneGeometry(30, 15), mats.hero);
  heroFace.position.set(0, 23, 0);
  const heroBack = new THREE.Mesh(new THREE.BoxGeometry(30.6, 15.6, 0.6), steel);
  heroBack.position.set(0, 23, -0.35);
  const heroPole = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.0, 15.6, 20), steel);
  heroPole.position.set(0, 7.8, -0.5);
  hero.add(heroFace, heroBack, heroPole);
  hero.position.set(29, 0, -46);
  hero.rotation.y = -0.36;
  scene.add(hero);
  /* roadside faces sit where the drive sees them, never behind a section's type */
  unipole(23.5, -176, -0.62, mats.avail, 16, 12);
  unipole(-23.5, -228, 0.62, mats.mark, 16, 12);

  /* the fade list: every bright object that could land behind the page's
     type — 24G faces, the gantry sign, the museum, the sail. Each frame
     its world box is projected to the screen and tested against the
     text's own rects; on overlap it steps out, smoothly */
  const fadeList = [];
  const addFade = (obj, apply, face) => fadeList.push({ obj, lb: null, a: 1, apply, face: !!face, hidden: false });   // lb: local bounds (an oriented box)
  let pulse = 1;
  const faceFade = (m) => {
    m.material = m.material.clone();
    m.material.transparent = true;
    const b = m.material.color.r;
    const rig = m.userData.rig;
    addFade(m, (a) => {
      m.material.opacity = a;
      m.visible = a > 0.02;
      m.material.color.setScalar(b * pulse);
      if (rig) { rig.st.opacity = a; rig.parts[0].visible = rig.parts[1].visible = a > 0.02; }
    }, true);
  };
  faces.concat(roadside).forEach(faceFade);

  /* ---------- the median lamps, their light on the road ---------- */
  const LAMPS = [];
  for (let z = 18; z > -405; z -= 24) LAMPS.push(z);         // none past the gantry: its sign and the finale stay clean
  const nL = LAMPS.length;
  const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 12, 0.26), flat('#202227'), nL);
  const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.16, 0.16), flat('#202227'), nL * 2);
  const HEAD = new THREE.Color(2.6, 1.55, 0.72);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.24, 0.5),
    masked(new THREE.MeshBasicMaterial({ color: HEAD.clone(), toneMapped: false, fog: true })), nL * 2);
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: glowTex('rgba(255,170,90,0.9)', 'rgba(255,170,90,0)'), transparent: true, opacity: 0.2,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
  }), nL * 2);
  LAMPS.forEach((z, i) => {
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.position.set(0, 6.9, z); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix);
    [-1, 1].forEach((s, j) => {
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.position.set(s * 1.7, 12.8, z); dummy.updateMatrix(); arms.setMatrixAt(i * 2 + j, dummy.matrix);
      dummy.position.set(s * 3.3, 12.62, z); dummy.updateMatrix(); heads.setMatrixAt(i * 2 + j, dummy.matrix);
      dummy.position.set(s * 4.2, 0.03, z); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(11, 11, 1);
      dummy.updateMatrix(); pools.setMatrixAt(i * 2 + j, dummy.matrix);
    });
  });
  scene.add(poles, arms, heads, pools);

  /* ---------- palms along both kerbs: silhouettes against the lit city ---------- */
  const PALM_Z = [];
  for (let z = 16; z > -440; z -= 15) PALM_Z.push(z);        // the Downtown plaza stays open
  const palmSpots = [];
  PALM_Z.forEach((z) => {
    [-19.5, 19.5].forEach((x) => {
      if (x > 0 && z > -52 && z < 6) return;                   // the hero frame: sign and headline stay clean
      if (Math.abs(x - 23.5) < 6 && [-176].some((uz) => Math.abs(z - uz) < 9)) return;
      if (Math.abs(x + 23.5) < 6 && [-228].some((uz) => Math.abs(z - uz) < 9)) return;
      palmSpots.push({ x: x + (rnd() - 0.5) * 1.5, z: z + (rnd() - 0.5) * 4, h: 8 + rnd() * 3.5, lean: (rnd() - 0.5) * 0.12 });
    });
  });
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, flat('#17130F'), palmSpots.length);
  const frondGeo = new THREE.SphereGeometry(1, 6, 4);
  frondGeo.scale(0.42, 0.07, 2.6);
  frondGeo.translate(0, 0, 2.4);
  const FRONDS = 7;
  const fronds = new THREE.InstancedMesh(frondGeo, flat('#0E150F'), palmSpots.length * FRONDS);
  palmSpots.forEach((p, i) => {
    dummy.position.set(p.x, 0, p.z); dummy.rotation.set(p.lean, 0, p.lean * 0.5); dummy.scale.set(1, p.h, 1);
    dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
    for (let f = 0; f < FRONDS; f++) {
      dummy.position.set(p.x - Math.sin(p.lean * 0.5) * p.h, p.h * Math.cos(p.lean), p.z + Math.sin(p.lean) * p.h);
      dummy.rotation.set(0.32 + rnd() * 0.22, (f / FRONDS) * Math.PI * 2 + rnd() * 0.4, 0, 'YXZ');
      dummy.scale.set(1, 1, 0.85 + rnd() * 0.3);
      dummy.updateMatrix();
      fronds.setMatrixAt(i * FRONDS + f, dummy.matrix);
    }
  });
  scene.add(trunks, fronds);

  /* ---------- traffic: tail lights pulling away, headlights coming on ---------- */
  const CARS = desktop ? 90 : 46;
  const carX = [], carZ = [], carSpeed = [], carDir = [];
  for (let c = 0; c < CARS; c++) {
    const forward = c % 2 === 0;
    const lane = [3.3, 6.9, 10.5, 14.1][(rnd() * 4) | 0];
    const x = forward ? lane : -lane;
    const z = 30 - rnd() * 1000;
    const speed = 13 + rnd() * 11;
    [-0.78, 0.78].forEach((o) => { carX.push(x + o); carZ.push(z); carSpeed.push(speed); carDir.push(forward ? -1 : 1); });
  }
  /* lights, not bodies: additive glows that fade as they come close, so
     nothing near the lens ever reads as a hard block */
  const carGeo = new THREE.BoxGeometry(0.17, 0.09, 0.55);
  carGeo.setAttribute('aX', new THREE.InstancedBufferAttribute(new Float32Array(carX), 1));
  carGeo.setAttribute('aZ0', new THREE.InstancedBufferAttribute(new Float32Array(carZ), 1));
  carGeo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(new Float32Array(carSpeed), 1));
  carGeo.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(carDir), 1));
  const carU = Object.assign({ uTime: { value: 0 }, uSmear: { value: 0 } }, fogU(40, 420));
  const cars = new THREE.InstancedMesh(carGeo, new THREE.ShaderMaterial({
    uniforms: Object.assign({}, carU, typeU),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: [
      'uniform float uTime, uSmear;',
      'attribute float aX, aZ0, aSpeed, aDir;',
      'varying float vD; varying float vDir;',
      'void main(){',
      '  float L = 1010.0, zMin = -980.0;',
      '  float z = aZ0 + aDir * aSpeed * uTime;',
      '  z = zMin + mod(z - zMin, L);',
      '  vec3 p = position;',
      '  p.z *= 1.0 + uSmear;',
      '  p += vec3(aX, 0.62, z);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0);',
      '  vD = -mv.z; vDir = aDir;',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      MASK,
      'uniform float uNear, uFar; uniform vec3 uFog;',
      'varying float vD; varying float vDir;',
      'void main(){',
      '  vec3 c = vDir < 0.0 ? vec3(2.1, 0.02, 0.015) : vec3(2.2, 2.05, 1.75);',
      '  float k = smoothstep(10.0, 62.0, vD) * (1.0 - 0.9 * smoothstep(uNear, uFar, vD));',
      '  gl_FragColor = vec4(c * k * typeMask(), 1.0);',
      END,
      '}',
    ].join('\n'),
  }), carX.length);
  cars.frustumCulled = false;
  scene.add(cars);

  /* ---------- the Metro: viaduct, pillars, a lit train ---------- */
  const MX = -27;
  /* the Red Line runs the drive and turns off before Downtown */
  const M_END = -440, M_LEN = 40 - M_END;
  const viaduct = new THREE.Mesh(new THREE.BoxGeometry(4, 1.6, M_LEN), flat('#1A1B1F'));
  viaduct.position.set(MX, 10.2, 40 - M_LEN / 2);
  scene.add(viaduct);
  /* the track's edge lights, dashed: the line that says Metro at night */
  const DASH = 5, nDash = Math.floor(M_LEN / DASH);
  const railLights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 2.2),
    masked(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.35, 0.48), toneMapped: false, fog: true })), nDash * 2);
  for (let i = 0; i < nDash; i++) {
    [-2.05, 2.05].forEach((o, j) => {
      dummy.position.set(MX + o, 11.05, 38 - i * DASH); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.updateMatrix(); railLights.setMatrixAt(i * 2 + j, dummy.matrix);
    });
  }
  scene.add(railLights);
  const NP = Math.floor((20 - M_END) / 30) + 1;
  const piers = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 9.6, 1.7), flat('#16171B'), NP);
  for (let i = 0; i < NP; i++) {
    dummy.position.set(MX, 4.8, 20 - i * 30); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.updateMatrix(); piers.setMatrixAt(i, dummy.matrix);
  }
  scene.add(piers);
  const trainTex = (() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#1B1D22'; g.fillRect(0, 0, 1024, 64);
    g.fillStyle = '#E20613'; g.fillRect(0, 48, 1024, 6);                 // the Red Line's stripe
    for (let x = 8; x < 1024; x += 26) { g.fillStyle = 'rgba(255,236,210,0.95)'; g.fillRect(x, 14, 18, 22); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const trainMat = new THREE.MeshBasicMaterial({ map: trainTex, toneMapped: false, fog: true, color: new THREE.Color(1.6, 1.6, 1.6) });
  /* the windows run down the sides only; roof, floor and the two ends are
     plain bodywork, the ends with a headlight strip */
  const trainEndTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#16171C'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#E20613'; g.fillRect(0, 48, 64, 5);
    g.fillStyle = 'rgba(255,240,220,0.95)'; g.fillRect(8, 36, 14, 6); g.fillRect(42, 36, 14, 6);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const trainEndMat = masked(new THREE.MeshBasicMaterial({ map: trainEndTex, toneMapped: false, fog: true, color: new THREE.Color(1.3, 1.3, 1.3) }), 0.18);
  const trainRoofMat = masked(new THREE.MeshBasicMaterial({ color: new THREE.Color('#1B1D22'), fog: true }), 0.18);
  const train = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.1, 66),
    [trainMat, trainMat, trainRoofMat, trainRoofMat, trainEndMat, trainEndMat]);
  trainTex.wrapS = THREE.RepeatWrapping;
  scene.add(train);
  /* it runs past the lens and along the type, so it dims per pixel
     behind words (a 66-unit box near the camera would always "overlap") */
  masked(trainMat, 0.18);

  /* ---------- landmarks on the way Downtown ---------- */
  /* Cayan Tower, the Marina's ninety-degree twist */
  const cay = [];
  const CN = 38, CH = 4.2;
  for (let i = 0; i < CN; i++) {
    const g = new THREE.BoxGeometry(10.5, CH, 10.5);
    g.rotateY((i / CN) * Math.PI / 2);
    g.translate(0, i * CH + CH / 2, 0);
    cay.push(g.toNonIndexed());
  }
  const cayan = new THREE.Mesh(mergeGeometries(cay), facade({ tint: '#111317', win: 0.08, lit: 0.7, far: 340 }));
  cayan.position.set(-62, 0, -122);
  scene.add(cayan);
  occluders.push(cayan);

  /* Museum of the Future: the lit ring on its green mound */
  const museumMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: Object.assign({ uTime: { value: 0 }, uAlpha: { value: 1 }, uDense: { value: 1 } }, fogU(60, 380), typeU),
    vertexShader: [
      'varying vec2 vUv; varying vec3 vN; varying float vD;',
      'void main(){',
      '  vUv = uv; vN = normalize(normalMatrix * normal);',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  vD = -mv.z;',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      MASK,
      'uniform float uTime, uNear, uFar, uAlpha, uDense; uniform vec3 uFog;',
      'varying vec2 vUv; varying vec3 vN; varying float vD;',
      'void main(){',
      // brushed steel: a silver rim light so the torus reads at night
      /* the base is clamped: |vN.z| can round past 1 on a face turned
         square to the camera, and pow() of a negative is NaN — one NaN
         pixel, spread by the bloom, blacked out the whole frame */
      '  float rim = pow(max(1.0 - abs(vN.z), 1e-4), 1.6);',
      '  float top = smoothstep(-0.2, 0.9, vN.y);',
      '  vec3 steel = vec3(0.05, 0.052, 0.06) + vec3(0.24, 0.25, 0.29) * rim * (0.45 + 0.55 * top);',
      // rows of glowing script, with gaps between the words — coarser on
      // small screens, so the glyphs never fall below a pixel
      '  float rows = vUv.y * mix(7.0, 11.0, uDense);',
      '  float row = floor(rows); float fy = fract(rows);',
      '  float band = smoothstep(0.12, 0.3, fy) * (1.0 - smoothstep(0.7, 0.88, fy));',
      '  float u = vUv.x * 520.0 * uDense + row * 17.0;',
      '  float glyph = smoothstep(0.5, 0.9, sin(u + sin(u * 0.13 + row) * 2.5) * sin(fy * 9.0 + u * 0.31));',
      '  float words = step(0.32, fract(sin(floor(vUv.x * 70.0) * 12.9898 + row * 4.1) * 43758.5453));',
      '  float shimmer = 0.85 + 0.15 * sin(uTime * 0.6 + row * 1.7);',
      '  vec3 col = steel + vec3(1.0, 0.8, 0.56) * band * glyph * words * 1.8 * shimmer;',
      // a landmark never leaves its own room: behind words it only dims, softly
      '  col *= mix(0.22, 1.0, typeMask());',
      '  gl_FragColor = vec4(mix(col, uFog, smoothstep(uNear, uFar, vD)), uAlpha);',
      END,
      '}',
    ].join('\n'),
  });
  const museum = new THREE.Group();
  const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), flat('#0C130D'));
  mound.scale.set(30, 8, 22);
  museum.add(mound);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(15, 6.2, 32, 128), museumMat);
  ring.scale.set(1, 1.3, 0.85);
  ring.position.y = 6 + (15 + 6.2) * 1.3;
  museum.add(ring);
  museum.position.set(62, 0, -214);
  museum.rotation.y = -0.85;
  scene.add(museum);

  /* each landmark stands in its own pool of uplight, so it reads as a
     place even at the canvas's quiet opacities */
  const upTex = glowTex('rgba(255,196,140,0.85)', 'rgba(255,196,140,0)');
  const uplights = [];
  const uplight = (x, z, s, o) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: upTex, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.06, z);
    m.scale.set(s, s, 1);
    scene.add(m);
    uplights.push(m);
  };
  uplight(62, -214, 96, 0.34);                                // Museum of the Future

  /* Emirates Towers: the twin triangles with their sloped crowns */
  const etMat = facade({ tint: '#232831', win: 0.09, lit: 0.6, far: 380 });
  const crownMat = masked(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.46, 0.55), toneMapped: false, fog: true }), 0.28);
  const twin = (x, z, h, r) => {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 3), etMat);
    body.position.set(x, h / 2, z); body.rotation.y = 0.45;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(r, h * 0.17, 3), crownMat);
    crown.position.set(x, h + h * 0.085, z); crown.rotation.y = 0.45;
    scene.add(body, crown);
    occluders.push(body);
    avPos.push(x, h + h * 0.17 + 0.6, z);
    avSeed.push(rnd());
  };
  twin(42, -262, 172, 9.2);
  twin(63, -250, 150, 8.6);                                   // side by side: the Frame's sightline stays open
  uplight(52, -256, 90, 0.3);                                 // Emirates Towers

  /* the Dubai Frame, gold, facing the road */
  const gold = masked(new THREE.MeshStandardMaterial({
    color: '#C99A45', metalness: 0.85, roughness: 0.3, emissive: new THREE.Color('#6E460C'), emissiveIntensity: 0.9,
    transparent: true,                                          // it fades in near its own rooms
  }), 0.22);
  const frameG = new THREE.Group();
  [-30, 30].forEach((x) => { const leg = new THREE.Mesh(new THREE.BoxGeometry(10, 150, 9), gold); leg.position.set(x, 75, 0); frameG.add(leg); });
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(70, 10, 9), gold);
  lintel.position.set(0, 147, 0);
  frameG.add(lintel);
  frameG.position.set(100, 0, -330);
  frameG.rotation.y = -0.95;
  scene.add(frameG);
  uplight(100, -330, 130, 0.3);                               // the Dubai Frame

  /* the Burj Al Arab, a lit sail on the far coast */
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 124);
  sailShape.bezierCurveTo(16, 116, 48, 72, 46, 0);
  sailShape.lineTo(0, 0);
  const sailGeo = new THREE.ExtrudeGeometry(sailShape, { depth: 10, bevelEnabled: false, curveSegments: 24 });
  sailGeo.translate(0, 0, -5);
  /* lit in the brand's two colours only — red, breathing to warm white */
  const sailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 0.03, 0.04), toneMapped: false, fog: false, transparent: true });
  const SAIL_R = new THREE.Color(0.42, 0.025, 0.035), SAIL_W = new THREE.Color(0.6, 0.57, 0.54);
  const arab = new THREE.Group();
  const sail = new THREE.Mesh(sailGeo, sailMat);
  arab.add(sail);
  addFade(sail, (a) => { sailMat.opacity = a; sail.visible = a > 0.02; });
  const mast = new THREE.Mesh(new THREE.BoxGeometry(3, 136, 3), flat('#2a2c33', { fog: false }));
  mast.position.set(-1.5, 68, 0);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 1, 24), flat('#30323a', { fog: false }));
  pad.position.set(-10, 98, 0);
  const island = new THREE.Mesh(new THREE.CylinderGeometry(36, 40, 2, 32), flat('#0d0e10', { fog: false }));
  island.position.y = 1;
  arab.add(mast, pad, island);
  arab.position.set(-260, 0, -520);
  arab.rotation.y = 1.15;
  scene.add(arab);

  /* ---------- THE BURJ KHALIFA ---------- */
  /* three wings round a hexagonal core, stepping back in a spiral as the
     tower rises, into the slender top and the spire */
  const TIER = 12.6, S = 26, WING_W = 9, CORE_R = 5.4, L0 = 24;
  const bparts = [];
  for (let k = 0; k < 3; k++) {
    for (let s = 0; s < S; s++) {
      const stepI = Math.floor((s + k) / 3);
      const L = L0 * (1 - stepI * 0.115);
      if (L <= CORE_R + 1.2) break;
      const g = new THREE.BoxGeometry(WING_W, TIER, L);
      g.translate(0, s * TIER + TIER / 2, L / 2);
      g.rotateY(k * (Math.PI * 2 / 3));
      bparts.push(g.toNonIndexed());
    }
  }
  const coreH = S * TIER + 40;
  const core = new THREE.CylinderGeometry(CORE_R * 0.82, CORE_R, coreH, 6);
  core.translate(0, coreH / 2, 0);
  bparts.push(core.toNonIndexed());
  const upper = new THREE.CylinderGeometry(2.0, 3.8, 52, 6);
  upper.translate(0, coreH + 26, 0);
  bparts.push(upper.toNonIndexed());
  const spireG = new THREE.CylinderGeometry(0.12, 1.7, 80, 8);
  spireG.translate(0, coreH + 52 + 40, 0);
  bparts.push(spireG.toNonIndexed());
  const BURJ_TOP = coreH + 52 + 80;

  const logoTex = new THREE.TextureLoader().load('assets/logo-512.png');
  logoTex.colorSpace = THREE.SRGBColorSpace;
  logoTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  /* projection mapping, the way the real light shows are made: a virtual
     projector stands where the finale's viewer stands, so from there the
     logo reads flat and whole, wrapped over every setback */
  /* aimed low on the shaft, where the three wings make the tower widest,
     so the mark lands as big as the building can carry it. It focuses
     down from a wide throw (PROJ_FOV0) into place as the scan completes */
  const PROJ_FOV0 = 30, PROJ_FOV1 = 17;
  const projector = new THREE.PerspectiveCamera(PROJ_FOV1, 1, 1, 3000);
  projector.position.set(BX - 22, 8, BZ + 135);
  projector.lookAt(BX - 1, 104, BZ);
  projector.updateMatrixWorld(true);
  const projVP = new THREE.Matrix4();
  let projFov = -1;
  const setProjector = (fov) => {
    if (Math.abs(fov - projFov) < 0.01) return;
    projFov = fov;
    projector.fov = fov;
    projector.updateProjectionMatrix();
    projVP.multiplyMatrices(projector.projectionMatrix, projector.matrixWorldInverse);
  };
  setProjector(PROJ_FOV1);
  const burjU = Object.assign({
    uLogo: { value: logoTex },
    uProjVP: { value: projVP }, uProjPos: { value: projector.position.clone() },
    uOn: { value: 0 }, uReveal: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uTier: { value: TIER },
  }, fogU(260, 2300), typeU);
  const burjMat = new THREE.ShaderMaterial({
    uniforms: burjU,
    vertexShader: VS_WORLD,
    fragmentShader: [
      MASK,
      'uniform sampler2D uLogo; uniform mat4 uProjVP; uniform vec3 uProjPos;',
      'uniform float uOn, uReveal, uFlash, uTime, uTier, uNear, uFar; uniform vec3 uFog;',
      'varying vec3 vW; varying vec3 vN; varying float vD; varying float vS;',
      HASH,
      'void main(){',
      '  vec3 n = normalize(vN);',
      '  float side = abs(n.y) > 0.5 ? 0.6 : 1.0;',
      '  float fins = smoothstep(0.82, 1.0, fract(vW.x * 0.6 + vW.z * 0.6));',
      '  float slab = smoothstep(0.86, 1.0, fract(vW.y * 0.32));',
      '  vec3 col = (vec3(0.006, 0.0075, 0.011) + vec3(0.018, 0.022, 0.032) * fins + vec3(0.01, 0.012, 0.016) * slab) * side;',
      '  float h = hash(floor(vec2(vW.x * 0.6 + vW.z * 0.6, vW.y * 0.32)));',
      '  col += vec3(0.55, 0.62, 0.8) * step(0.9, h) * 0.05;',
      // the stepped silhouette traced in light
      '  float tr = mod(vW.y, uTier);',
      '  col += vec3(0.75, 0.82, 1.0) * smoothstep(uTier - 0.6, uTier, tr) * 0.3 * step(abs(n.y), 0.5);',
      // the LED facade: a red wash, then 24G scanned up the tower
      '  float tm = typeMask();',
      '  if (uOn > 0.001 && dot(n, normalize(uProjPos - vW)) > 0.04) {',
      // the red wash: an LED dot field over every face the show can reach
      '    vec2 px = fract(vec2(vW.x + vW.z, vW.y) * 2.2);',
      '    float led = step(0.16, px.x) * step(px.x, 0.84) * step(0.16, px.y) * step(px.y, 0.84);',
      '    col += vec3(0.34, 0.004, 0.012) * led * uOn * 0.3;',
      '    vec4 c = uProjVP * vec4(vW, 1.0);',
      '    if (c.w > 0.0) {',
      '      vec2 uv = c.xy / c.w * 0.5 + 0.5;',
      '      if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {',
      '        vec4 lg = texture2D(uLogo, uv);',
      '        vec2 lp = fract(uv * 92.0);',
      '        float ldot = step(0.14, lp.x) * step(lp.x, 0.86) * step(0.14, lp.y) * step(lp.y, 0.86);',
      '        float shown = step(uv.y, uReveal);',
      // behind words the mark all but leaves (the facade only dims)
      '        col = mix(col, lg.rgb * 1.35 * (0.55 + 0.45 * ldot), lg.a * shown * uOn * mix(0.12, 1.0, tm));',
      '        float scan = (1.0 - smoothstep(0.0, 0.028, abs(uv.y - uReveal))) * step(uReveal, 0.995);',
      '        col += vec3(2.2, 0.35, 0.35) * scan * uOn * step(0.02, lg.a + 0.02);',
      // the lock-in: one white flash through the mark as the scan lands
      '        col += vec3(1.7, 1.6, 1.5) * uFlash * lg.a * shown * uOn * (0.6 + 0.4 * ldot);',
      '      }',
      '    }',
      '  }',
      '  col *= mix(0.3, 1.0, tm);',
      '  gl_FragColor = vec4(mix(col, uFog, smoothstep(uNear, uFar, vD) * 0.85), 1.0);',
      END,
      '}',
    ].join('\n'),
  });
  const burj = new THREE.Mesh(mergeGeometries(bparts), burjMat);
  burj.position.set(BX, 0, BZ);
  scene.add(burj);
  avPos.push(BX, BURJ_TOP + 0.8, BZ);
  avSeed.push(0.3);
  avGeo.setAttribute('position', new THREE.Float32BufferAttribute(avPos, 3));
  avGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(avSeed, 1));

  /* ---------- the Downtown gantry ---------- */
  const GZ = -430;
  [1.4, 16.6].forEach((gx) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 15, 0.6), flat('#25272D'));
    post.position.set(gx, 7.5, GZ);
    scene.add(post);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(15.8, 0.9, 0.9), flat('#25272D'));
  beam.position.set(9, 14.4, GZ);
  scene.add(beam);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(13, 4.9), mats.sign);
  sign.position.set(9, 17.4, GZ + 0.5);
  scene.add(sign);
  sign.material = masked(sign.material.clone(), 0.22);       // dims behind words, never leaves its room

  /* ---------- dust in the lamplight; the city's glitter to the horizon ---------- */
  const DUST = desktop ? 1100 : 450;
  const dPos = new Float32Array(DUST * 3), dSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dPos[i * 3] = -34 + rnd() * 68;
    dPos[i * 3 + 1] = 0.5 + rnd() * 42;
    dPos[i * 3 + 2] = 26 - rnd() * 520;
    dSeed[i] = rnd();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dSeed, 1));
  const dustU = { uTime: { value: 0 } };
  const dust = new THREE.Points(dustGeo, new THREE.ShaderMaterial({
    uniforms: dustU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: [
      'uniform float uTime; attribute float aSeed; varying float vA;',
      'void main(){',
      '  vec3 p = position;',
      '  p.y += sin(uTime * 0.21 + aSeed * 6.283) * 0.9;',
      '  p.x += cos(uTime * 0.17 + aSeed * 9.0) * 0.6;',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
      '  gl_PointSize = min(3.5, (0.8 + aSeed * 1.8) * (60.0 / max(6.0, -mv.z)));',
      '  vA = (0.12 + aSeed * 0.3) * (1.0 - smoothstep(40.0, 150.0, -mv.z));',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'varying float vA;',
      'void main(){',
      '  float d = length(gl_PointCoord - 0.5);',
      '  if (d > 0.5) discard;',
      '  gl_FragColor = vec4(vec3(1.0, 0.76, 0.6), vA * smoothstep(0.5, 0.05, d));',
      END,
      '}',
    ].join('\n'),
  }));
  dust.frustumCulled = false;
  scene.add(dust);

  const GLIT = desktop ? 5200 : 2000;
  const gPos = new Float32Array(GLIT * 3), gSeed = new Float32Array(GLIT);
  for (let i = 0; i < GLIT; i++) {
    let x = -1100 + rnd() * 2200;
    if (Math.abs(x) < 120) x += Math.sign(x || 1) * 120;
    gPos[i * 3] = x;
    gPos[i * 3 + 1] = 0.6 + rnd() * 3;
    gPos[i * 3 + 2] = 200 - rnd() * 1900;
    gSeed[i] = rnd();
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  gGeo.setAttribute('aSeed', new THREE.BufferAttribute(gSeed, 1));
  const glitU = { uTime: dustU.uTime, uDim: { value: 0 } };
  const glitter = new THREE.Points(gGeo, new THREE.ShaderMaterial({
    uniforms: glitU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: [
      'uniform float uTime, uDim; attribute float aSeed; varying float vA; varying float vS;',
      'void main(){',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  gl_PointSize = clamp(420.0 / -mv.z, 1.0, 2.6);',
      '  vA = (0.35 + 0.65 * fract(aSeed * 7.31)) * (0.75 + 0.25 * sin(uTime * (0.6 + aSeed) + aSeed * 50.0)) * (1.0 - 0.7 * uDim);',
      '  vA *= smoothstep(60.0, 220.0, -mv.z) * (1.0 - smoothstep(1300.0, 2100.0, -mv.z));',
      '  vS = aSeed;',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'varying float vA; varying float vS;',
      'void main(){',
      '  float d = length(gl_PointCoord - 0.5);',
      '  if (d > 0.5) discard;',
      '  vec3 c = mix(vec3(1.0, 0.62, 0.32), vec3(0.75, 0.82, 1.0), step(0.6, vS));',
      '  gl_FragColor = vec4(c * 1.3, vA * smoothstep(0.5, 0.0, d));',
      END,
      '}',
    ].join('\n'),
  }));
  glitter.frustumCulled = false;
  scene.add(glitter);

  /* ---------- the hero unipole's stance ---------- */
  let heroOp = 1, portrait = false;
  const placeHero = () => {
    portrait = innerWidth / innerHeight < 0.9;
    /* landscape: right of the headline. Portrait: the headline owns the
       width, so the unipole rises on a taller pole into the free band
       under the header — the desktop composition, stacked. */
    if (portrait) {
      hero.position.set(21, 0, -70); hero.rotation.y = -0.2; hero.scale.setScalar(0.45);
      heroFace.position.y = heroBack.position.y = 81;
      heroPole.scale.y = 4.75; heroPole.position.y = 37;
    } else {
      hero.position.set(29, 0, -46); hero.rotation.y = -0.36; hero.scale.setScalar(1);
      heroFace.position.y = heroBack.position.y = 23;
      heroPole.scale.y = 1; heroPole.position.y = 7.8;
    }
    heroOp = portrait ? 0.7 : 1;
  };
  placeHero();

  /* ---------- rooms: one per home-page section, Downtown last ---------- */
  const ST = [
    /* landmarks sit in the right of the frame — the side the left-aligned
       type (headlines held to ~13ch) leaves free. Every camera stays on
       the road or above the roofs: none ever enters a tower lot */
    { pos: V(7, 2.6, 12),            look: V(9.6, 6.4, -30),   op: 1.0,  fov: 50, bloom: 0.62 },  // hero: SZR at street level
    { pos: V(6, 96, -10),            look: V(8, 0, -200),      op: 0.34, fov: 50, bloom: 0.55 },  // network: the road from the air
    { pos: V(6, 10, -100),           look: V(20, 38, -214),    op: 0.6,  fov: 50, bloom: 0.55 },  // what: Museum of the Future, whole, right
    { pos: V(-6, 30, -60),           look: V(-34, 86, -262),   op: 0.55, fov: 56, bloom: 0.5 },   // work: Emirates Towers, crowns and all
    { pos: V(-14, 44, -245),         look: V(53, 81, -379),    op: 0.6,  fov: 70, bloom: 0.5 },   // numbers: the Dubai Frame, face on, whole
    { pos: V(-1, 4.5, -390),         look: V(-6, 9, -440),     op: 0.7,  fov: 50, bloom: 0.5 },   // cta: the gantry, the Burj behind it
    { pos: V(BX - 30, 4, BZ + 170),  look: V(BX - 58, 120, BZ), op: 1.0, fov: 52, bloom: 0.34 },  // finale: the Burj Khalifa, right of the closing line
    { pos: V(BX - 32, 10, BZ + 112), look: V(BX - 32, 155, BZ), op: 1.0, fov: 56, bloom: 0.3 },   // footer: under it, looking up (between the link columns)
  ];
  /* portrait screens: type spans the width, so landmarks stand in the
     upper band, centred; the Downtown rooms aim straight at the Burj */
  const ST_PORTRAIT = {
    2: { pos: V(4, 24, -40), look: V(62, -11, -214) },         // the ring above the kicker
    3: { pos: V(10, 24, -120), look: V(52, 104, -256) },       // the towers' crowns in the top band, above the label
    4: { pos: V(-14, 44, -245), look: V(100, 66, -330) },      // the Frame, centred and whole
    5: { pos: V(9, 4, -392), look: V(9, 8.5, -440) },
    6: { pos: V(BX - 30, 4, BZ + 170), look: V(BX - 1, 112, BZ) },
    7: { pos: V(BX - 30, 10, BZ + 125), look: V(BX - 2, 175, BZ) },
  };
  const stationAt = (i) => (portrait && ST_PORTRAIT[i]) || ST[i];
  const DOLLY = V(6, 14, -22), DOLLY_P = V(0.5, 14, -26);        // the finale's push-in while it holds

  /* interior pages: one room each, the same city. `look` frames the
     landmark right of the head's type; portrait aims at it (`aim`) */
  const ROOMS = {
    network:      { pos: V(6, 96, -10),           look: V(8, 0, -200),       aim: V(8, 0, -200),      fov: 50, op: 0.42, bloom: 0.55, dolly: V(0, -16, -70) },
    work:         { pos: V(-6, 30, -60),          look: V(-34, 86, -262),    aim: V(52, 95, -256),    fov: 56, op: 0.62, bloom: 0.5,  dolly: V(1, 4, -24),
                    P: { pos: V(10, 24, -120), look: V(52, 104, -256) } },
    capabilities: { pos: V(6, 2, -402),           look: V(-7, 12.5, -440),   aim: V(9, 6, -430),      fov: 56, op: 0.62, bloom: 0.5,  dolly: V(0, 1.2, -9) },
    studio:       { pos: V(-14, 44, -245),        look: V(53, 81, -379),     aim: V(100, 70, -330),   fov: 70, op: 0.6,  bloom: 0.5,  dolly: V(0, 2, -14) },
    contact:      { pos: V(BX - 40, 6, BZ + 190), look: V(BX - 70, 128, BZ), aim: V(BX, 48, BZ),      fov: 52, op: 0.85, bloom: 0.34, dolly: V(6, 10, -30), lit: true },
    journal:      { pos: V(-15, 7, -150),         look: V(-2, 16, -10),      aim: V(-27, 2, -60),     fov: 54, op: 0.6,  bloom: 0.5,  dolly: V(0, 0, 26) },
  };
  const ROOM = HOME ? null : (ROOMS[PAGE] || ROOMS.network);

  const SECTIONS = ['.hero', '#network', '#what', '#work', '#numbers', '#cta', '#finale', '.site-footer'].map((s) => document.querySelector(s));
  const finaleEl = document.querySelector('#finale');
  let bounds = [], docH = 0, finTop = 0, finH = 1;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (x) => x * x * (3 - 2 * x);

  /* the page's type, measured once per layout in document px: what the
     fade list and the shader mask keep clear. Pinned set pieces are
     handled whole (setPiece), so their contents are skipped here */
  const TYPE_SEL = [
    '.hero__lead', '.hero__title .display', '.hero__row .lede', '.hero__ctas > *', '.hero__ticker > *',
    'main .kicker__label', 'main .kicker__index', 'main .display', 'main .lede', 'main .cta-row > *', 'main .cta-note', 'main .clients li > *',
    'main .stat', 'main .finale__coord', 'main .finale__line', 'main .finale__rule', 'main .page-head .meta', 'main .sample-note',
    'main .case', 'main .cap', 'main .card', 'main .map', 'main .filters', 'main form', 'main .contact-list',
    'main .post', 'main .formats', 'main .founder', 'main .since', 'main .net-empty',
    '.site-footer .foot-grid > *', '.site-footer .foot-legal > *',
  ].join(', ');
  let typeDoc = [];
  const act = [];
  /* text blocks are measured to their glyphs, not their box: a headline's
     block spans the column, its words don't. Only x is tightened — line
     reveals move text vertically, never sideways */
  const TIGHT = '.display, .lede, .hero__lead, .finale__line, .finale__coord, .cta-note, .meta';
  const rg = document.createRange();
  const glyphX = (el, b) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let x0 = Infinity, x1 = -Infinity, node;
    while ((node = w.nextNode())) {
      if (!node.nodeValue.trim()) continue;
      rg.selectNodeContents(node);
      const rs = rg.getClientRects();
      for (let i = 0; i < rs.length; i++) {
        if (rs[i].width > 0) { if (rs[i].left < x0) x0 = rs[i].left; if (rs[i].right > x1) x1 = rs[i].right; }
      }
    }
    return x1 > x0 ? [Math.max(b.left, x0), Math.min(b.right, x1)] : [b.left, b.right];
  };
  /* the fixed header is type too (it never scrolls: viewport px) */
  let headRects = [];
  const measureType = () => {
    const sy = window.scrollY || 0;
    typeDoc = [];
    document.querySelectorAll(TYPE_SEL).forEach((el) => {
      if (el.closest('.fly, .line')) return;
      const b = el.getBoundingClientRect();
      if (b.width * b.height < 4) return;                       // by area: a 2 px rule still counts
      const x = el.matches(TIGHT) ? glyphX(el, b) : [b.left, b.right];
      typeDoc.push(x[0], b.top + sy, x[1], b.bottom + sy);
    });
    headRects = [];
    const hd = document.querySelector('.site-head');
    if (hd) {
      const hb = hd.getBoundingClientRect().bottom;
      hd.querySelectorAll('.brand, .nav a, .nav-toggle').forEach((el) => {
        const b = el.getBoundingClientRect();
        if (b.width > 2 && b.height > 2 && b.bottom <= hb + 2) headRects.push(b.left, b.top, b.right, b.bottom);
      });
    }
  };

  /* boundary ramps, made pin-proof and non-overlapping: the camera leaves
     a room as the next section's top passes 85% of the viewport and
     arrives by 30%; a ramp never starts before the last one ends, so
     every room is held in its designed frame */
  const measureAnchors = () => {
    const dh = document.documentElement.scrollHeight, vh = innerHeight;
    docH = dh;
    measureType();
    cool = Math.max(cool, 30);                                     // the governor ignores the layout's hiccup
    if (!HOME || dh <= vh) return;
    const fr = (y) => clamp01(y / (dh - vh));
    bounds = [];
    for (let i = 1; i < SECTIONS.length; i++) {
      if (!SECTIONS[i]) { bounds.push({ a: 2, b: 3 }); continue; }
      const top = SECTIONS[i].getBoundingClientRect().top + scrollY;
      let a = fr(top - vh * 0.85);
      const prev = bounds[bounds.length - 1];
      if (prev && a < prev.b) a = prev.b;
      bounds.push({ a, b: Math.max(fr(top - vh * 0.3), a + 0.0005) });
    }
    if (finaleEl) {
      const r = finaleEl.getBoundingClientRect();
      finTop = r.top + scrollY; finH = Math.max(1, r.height);
    }
  };
  const stationCoord = (s) => {
    let r = 0;
    for (let i = 0; i < bounds.length; i++) r += clamp01((s - bounds[i].a) / (bounds[i].b - bounds[i].a));
    return r;
  };

  /* ---------- postprocessing: bloom + velocity colour split (Full tier) ---------- */
  let composer = null, rgbPass = null, bloomPass = null, bloomScale = 0.5;
  if (useComposer) {
    /* multisampled target: the composer path keeps its anti-aliasing;
       bloom runs at reduced resolution, where it can't be told apart */
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: weak ? 2 : 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.62, 0.55, 0.8);
    composer.addPass(bloomPass);
    rgbPass = new ShaderPass(RGBShiftShader);
    rgbPass.uniforms.amount.value = 0.0006;
    composer.addPass(rgbPass);
    composer.addPass(new OutputPass());
  }

  /* ---------- frame ---------- */
  const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
  addEventListener('pointermove', (e) => { mouse.tx = e.clientX / innerWidth; mouse.ty = e.clientY / innerHeight; }, { passive: true });
  const camPos = new THREE.Vector3(), look = new THREE.Vector3();
  const _c = new THREE.Vector3(), _occ = new THREE.Vector3(), _hits = [];
  const occRay = new THREE.Raycaster();
  let occTick = 0;
  let railR = 0, canvasOp = 1, lastOp = -1, firstFrame = true, fovNow = 50;
  /* re-sizing the canvas wipes its pixels, so a resize or a governor rung
     is only ever applied at the top of compose(), in a frame that draws */
  let sizeDue = false, rungDue = null;
  let flashed = false, flashAt = 0, comp = 0, compT = 0, tier = 0, museumA = 1, frameA = 1, useComp = !!composer, bloomK = 1, cool = 0;
  const clock = new THREE.Clock();

  const size = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); }
    if (bloomPass) bloomPass.setSize(innerWidth * bloomScale, innerHeight * bloomScale);
    museumMat.uniforms.uDense.value = Math.max(0.42, Math.min(1, innerWidth / 1440));
    placeHero();
    measureAnchors();
  };
  size();
  addEventListener('resize', () => { sizeDue = true; });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureAnchors);
  addEventListener('load', measureAnchors);
  setTimeout(measureAnchors, 1600);
  if (window.ScrollTrigger) window.ScrollTrigger.addEventListener('refresh', measureAnchors);
  /* the type keeps settling after load (curtain, split lines, late
     fonts): re-measure when the page is revealed, and once a second
     whenever the scroll is at rest */
  document.addEventListener('page:revealed', () => setTimeout(measureAnchors, 120));
  setInterval(() => {
    if (!document.hidden && Math.abs((window.__site && window.__site.velocity) || 0) < 0.05) measureType();
  }, 1000);

  /* does this object's projected (oriented) box sit on the page's type? */
  const overType = (F, vw, vh) => {
    const b = F.lb, mw = F.obj.matrixWorld;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let k = 0; k < 8; k++) {
      _c.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).applyMatrix4(mw).project(camera);
      if (_c.z > 1) return true;                                 // reaching past the lens: close enough to step aside
      const sx = (_c.x + 1) * 0.5 * vw, sy = (1 - _c.y) * 0.5 * vh;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx;
      if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    }
    if (x1 < 0 || x0 > vw || y1 < 0 || y0 > vh) return false;
    if (x0 < -2 || x1 > vw + 2 || y0 < 64 || y1 > vh + 2) return true;   // never half a billboard cut by the frame (or under the header)
    for (let i = 0; i < act.length; i += 4) {
      if (x0 < act[i + 2] && x1 > act[i] && y0 < act[i + 3] && y1 > act[i + 1]) return true;
    }
    return false;
  };
  const setPieceOn = () => !!((window.__fly && window.__fly.on) || (window.__line && window.__line.on));

  const compose = () => {
    if (rungDue) { const step = rungDue; rungDue = null; sizeDue = false; step(); }   // every rung re-sizes
    else if (sizeDue) { sizeDue = false; size(); }
    const site = window.__site || { scroll: 0, velocity: 0 };
    const v = site.velocity || 0;
    const t = clock.getElapsedTime();
    const tt = reduced ? 0 : t;
    const vw = innerWidth, vh = innerHeight, sy = window.scrollY || 0;
    const sp = setPieceOn();
    if (document.documentElement.scrollHeight !== docH) measureAnchors();

    let r, i0 = 0, i1 = 0, f = 0, fovT, opT, bloomT, fp = 0;
    if (HOME) {
      const target = stationCoord(site.scroll);
      /* reduced motion cuts between rooms instead of flying the city past */
      railR = reduced ? Math.round(target) : railR + (target - railR) * (firstFrame ? 1 : 0.07);
      r = Math.max(0, Math.min(ST.length - 1, railR));
      i0 = Math.floor(r); i1 = Math.min(ST.length - 1, i0 + 1); f = smooth(r - i0);
      camPos.lerpVectors(stationAt(i0).pos, stationAt(i1).pos, f);
      look.lerpVectors(stationAt(i0).look, stationAt(i1).look, f);
      /* the finale: how far Downtown has been read */
      fp = finaleEl ? clamp01((sy + vh * 0.6 - finTop) / (finH * 0.9)) : (r >= 6 ? 1 : 0);
      if (i0 === 6) camPos.addScaledVector(portrait ? DOLLY_P : DOLLY, fp * (1 - f));
      burjU.uOn.value = clamp01(fp * 3.5);
      burjU.uReveal.value = clamp01((fp - 0.12) / 0.62);
      fovT = ST[i0].fov + (ST[i1].fov - ST[i0].fov) * f;
      const op0 = i0 === 0 ? ST[0].op * heroOp : ST[i0].op;
      opT = op0 + (ST[i1].op - op0) * f;
      bloomT = ST[i0].bloom + (ST[i1].bloom - ST[i0].bloom) * f;
    } else {
      /* one room: it drifts, and dollies in as the page is read; the
         canvas steps back once the head has scrolled away */
      r = 3;
      const p = smooth(clamp01(site.scroll * 1.4));
      const pose = portrait && ROOM.P;
      camPos.copy(pose ? pose.pos : ROOM.pos).addScaledVector(ROOM.dolly, p);
      look.copy(pose ? pose.look : portrait ? ROOM.aim : ROOM.look);
      if (!reduced) { camPos.x += Math.sin(t * 0.07) * 1.4; camPos.y += Math.sin(t * 0.05 + 1) * 0.7; }
      burjU.uOn.value = ROOM.lit ? 1 : 0;
      burjU.uReveal.value = ROOM.lit ? 1 : 0;
      fovT = ROOM.fov;
      opT = ROOM.op * (portrait ? 0.78 : 1) * (1 - 0.45 * smooth(clamp01((sy - vh * 0.35) / (vh * 0.8))));
      bloomT = ROOM.bloom;
    }
    if (sp) opT *= HOME ? 1 : 0.6;                               // a pinned DOM set piece leads

    /* the mark focuses down into place as the scan completes, then one
       white flash locks it in; the city holds its breath around it */
    const rev = burjU.uReveal.value;
    setProjector(PROJ_FOV0 + (PROJ_FOV1 - PROJ_FOV0) * (1 - Math.pow(1 - rev, 3)));
    /* the page shares the beat: motion.js lights the closing line on lock */
    if (rev >= 0.999 && !flashed) { flashed = true; flashAt = t; if (HOME) document.dispatchEvent(new CustomEvent('finale:lock')); }
    if (rev < 0.9 && flashed) { flashed = false; if (HOME) document.dispatchEvent(new CustomEvent('finale:unlock')); }
    burjU.uFlash.value = (HOME && flashed && !reduced) ? Math.exp(-(t - flashAt) * 3.2) : 0;
    const dim = HOME ? smooth(clamp01((fp - 0.05) / 0.45)) : (ROOM.lit ? 0.55 : 0);
    for (let i = 0; i < facades.length; i++) {
      facades[i].uniforms.uTime.value = tt;
      facades[i].uniforms.uWin.value = facades[i].userData.win * (1 - 0.72 * dim);
    }
    glitU.uDim.value = dim;

    if (!reduced) {
      mouse.x += (mouse.tx - mouse.x) * 0.05;
      mouse.y += (mouse.ty - mouse.y) * 0.05;
    }
    camera.position.copy(camPos);
    camera.position.x += (mouse.x - 0.5) * 0.9;
    camera.position.y += (0.5 - mouse.y) * 0.5;
    camera.lookAt(look);
    camera.rotation.z += Math.max(-0.05, Math.min(0.05, v * 0.006));
    if (Math.abs(fovT - fovNow) > 0.01) { fovNow = fovT; camera.fov = fovT; camera.updateProjectionMatrix(); }

    canvasOp += (opT - canvasOp) * (reduced ? 1 : 0.08);
    if (Math.abs(canvasOp - lastOp) > 0.004) { worldCanvas.style.opacity = canvasOp.toFixed(3); lastOp = canvasOp; }

    // the hero's own unipole holds the first frame, and is gone once it is left
    hero.visible = HOME && r < 0.85;

    /* the type, in viewport px: uploaded for the shader mask, and tested
       against every fade object's projected box */
    act.length = 0;
    for (let i = 0; i < headRects.length; i++) act.push(headRects[i]);   // the fixed header first: it is always on screen
    for (let i = 0; i < typeDoc.length; i += 4) {
      const y0 = typeDoc[i + 1] - sy, y1 = typeDoc[i + 3] - sy;
      if (y1 < -40 || y0 > vh + 40) continue;
      act.push(typeDoc[i], y0, typeDoc[i + 2], y1);
    }
    let n = 0;
    for (let i = 0; i < act.length && n < TR_MAX; i += 4, n++) {
      typeU.uTR.value[n].set(act[i] - 6, act[i + 1] - 6, act[i + 2] + 6, act[i + 3] + 6);
    }
    typeU.uTRn.value = n;
    typeU.uView.value.set(renderer.getPixelRatio(), vh);

    // the city lives: faces breathe — and step out from behind the type
    pulse = reduced ? 1 : 0.86 + 0.14 * Math.sin(t * 0.9);
    camera.updateMatrixWorld();
    /* a face half hidden by a tower reads as a cropped mark: rays to an
       on-screen face (centre and both edges) test the buildings, and a
       blocked face steps out like one behind type. One face per frame, in
       rotation, so the cost is a sliver every frame instead of a spike */
    {
      const nF = fadeList.length;
      const from = reduced ? 0 : (occTick++ % Math.max(1, nF)), to = reduced ? nF : from + 1;
      for (let i = from; i < to; i++) {
        const F = fadeList[i];
        if (!F.face || !F.lb) continue;
        F.hidden = false;
        const mw = F.obj.matrixWorld;
        for (let k = 0; k < 3 && !F.hidden; k++) {
          _occ.set(k === 0 ? 0 : (k === 1 ? F.lb.min.x : F.lb.max.x) * 0.84, 0, 0).applyMatrix4(mw);
          _c.copy(_occ).project(camera);
          if (_c.z > 1 || _c.x < -1 || _c.x > 1 || _c.y < -1 || _c.y > 1) continue;
          const dist = camera.position.distanceTo(_occ);
          occRay.set(camera.position, _occ.sub(camera.position).normalize());
          occRay.far = Math.max(0, dist - 0.4);
          _hits.length = 0;
          occRay.intersectObjects(occluders, false, _hits);
          if (_hits.length) F.hidden = true;
        }
      }
    }
    for (let i = 0; i < fadeList.length; i++) {
      const F = fadeList[i];
      const want = (sp || F.hidden || overType(F, vw, vh)) ? 0 : 1;
      F.a += (want - F.a) * (reduced ? 1 : 0.12);
      F.apply(F.a);
    }
    /* landmarks keep to their rooms: the sail belongs to the aerial view,
       the museum to its own room (and the view from the air) */
    arab.visible = HOME ? r > 0.6 : PAGE === 'network';
    const museumOn = HOME ? Math.abs(r - 2) <= 0.9 : PAGE === 'network';
    museumA += ((museumOn ? 1 : 0) - museumA) * (reduced ? 1 : 0.08);
    museumMat.uniforms.uAlpha.value = museumA;
    museum.visible = museumA > 0.02;
    uplights[0].material.opacity = 0.34 * museumA;
    /* the Frame stands only near its own rooms (seen from elsewhere it
       reads as a stray gold stroke, edge-on) */
    const frameOn = HOME ? Math.abs(r - 4) <= 0.85 : PAGE === 'studio';
    frameA += ((frameOn ? 1 : 0) - frameA) * (reduced ? 1 : 0.08);
    gold.opacity = frameA;
    frameG.visible = frameA > 0.02;
    uplights[2].material.opacity = 0.3 * frameA;
    /* from the air, every 24G face is a beacon: the network is the product */
    beaconU.uOn.value = HOME ? clamp01(1 - Math.abs(r - 1) / 0.7) : (PAGE === 'network' ? 1 : 0);
    beaconU.uTime.value = tt;

    museumMat.uniforms.uTime.value = tt;
    burjU.uTime.value = tt;
    avU.uTime.value = tt;
    dustU.uTime.value = tt;
    carU.uTime.value = tt;
    carU.uSmear.value += (Math.min(4, Math.abs(v) * 1.6) - carU.uSmear.value) * 0.1;
    /* the Red Line, northbound, turning off before Downtown; on the
       journal page it crosses the frame every ~9 s */
    const tz = PAGE === 'journal' ? 40 - ((tt * 26 + 150) % 230) : 60 - ((tt * 26) % (60 - M_END));
    train.position.set(MX, 12.6, tz);
    train.visible = !HOME || r < 5.2;
    sailMat.color.lerpColors(SAIL_R, SAIL_W, 0.5 + 0.5 * Math.sin(tt * 0.3));

    /* when the governor has dropped bloom, exposure and the lamps make up
       for it gradually, so the look holds instead of popping */
    comp += (compT - comp) * 0.04;
    renderer.toneMappingExposure = 1 + 0.16 * comp;
    heads.material.color.copy(HEAD).multiplyScalar(1 + 0.3 * comp);
    pools.material.opacity = (0.2 + 0.12 * comp) * (1 - 0.6 * dim);

    if (bloomPass) bloomPass.strength = bloomT * bloomK;
    if (rgbPass) rgbPass.uniforms.amount.value = 0.0006 + Math.min(0.0032, Math.abs(v) * 0.0026);
    if (useComp && composer) composer.render(); else renderer.render(scene, camera);
    /* the first composed frame is on screen: the page curtain may lift */
    if (firstFrame) {
      window.__worldReady = true;
      window.__worldReadyAt = Math.round(performance.now());
      requestAnimationFrame(() => document.dispatchEvent(new Event('world:ready')));
    }
    firstFrame = false;
  };

  /* ---------- run ---------- */
  let tabOn = !document.hidden;
  document.addEventListener('visibilitychange', () => { tabOn = !document.hidden; });

  scene.updateMatrixWorld(true);
  fadeList.forEach((F) => {
    const g = F.obj.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    F.lb = g.boundingBox;
  });

  /* ---------- the network from the air: a beacon on every 24G face ---------- */
  const bPos = [], bSeed = [], wp = new THREE.Vector3();
  faces.concat(roadside, [heroFace]).forEach((m) => {
    m.getWorldPosition(wp);
    bPos.push(wp.x, wp.y + 2.5, wp.z);
    bSeed.push(rnd());
  });
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  bGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(bSeed, 1));
  const beaconU = Object.assign({ uTime: { value: 0 }, uOn: { value: 0 } }, typeU);
  const beacons = new THREE.Points(bGeo, new THREE.ShaderMaterial({
    uniforms: beaconU, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: [
      'uniform float uTime, uOn; attribute float aSeed; varying float vA;',
      'void main(){',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  vA = uOn * (0.6 + 0.4 * sin(uTime * 2.1 + aSeed * 6.283));',
      '  gl_PointSize = uOn > 0.001 ? clamp(8200.0 / -mv.z, 7.0, 58.0) : 0.0;',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      MASK,
      'varying float vA;',
      'void main(){',
      '  float d = length(gl_PointCoord - 0.5);',
      '  if (d > 0.5) discard;',
      '  vec3 c = vec3(2.2, 0.05, 0.07) * smoothstep(0.5, 0.0, d) * 0.7 + vec3(2.4, 1.7, 1.6) * smoothstep(0.2, 0.0, d);',
      '  gl_FragColor = vec4(c * vA * typeMask(), 1.0);',
      END,
      '}',
    ].join('\n'),
  }));
  beacons.frustumCulled = false;
  beacons.renderOrder = 2;
  scene.add(beacons);

  let govDbg = null;
  if (reduced) {
    let pending = false;
    const still = () => {
      if (pending || dead) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; compose(); });
    };
    addEventListener('scroll', still, { passive: true });
    addEventListener('resize', still);
    compose();
  } else {
    /* frame-time governor: a two-way ladder, judged on 90-frame windows by
       a trimmed mean (the 5 slowest frames dropped — a 144 Hz panel's
       frame times are bimodal, and a median flips between the modes).
       Three slow windows in a row (over 24 ms: frames missing beats) step
       one rung down; eight steady windows step one back up on probation —
       if either of the next two windows is slow it steps straight back and
       doubles the wait before trying again. Bloom resolution and MSAA
       go first, then pixels, the composer last (the look compensated,
       anti-aliased, at full 1x). Sampling pauses after a layout refresh,
       during flings, under pinned set pieces and between rooms. A rung
       is queued (rungDue), never applied after the frame has drawn: it
       re-sizes the canvas, and a wiped canvas would reach the screen
       as a black flash. */
    const baseRatio = renderer.getPixelRatio();
    const setSamples = (n) => {
      if (!composer) return;
      [composer.renderTarget1, composer.renderTarget2].forEach((rt) => { if (rt.samples !== n) { rt.samples = n; rt.dispose(); } });
    };
    const rungs = [
      {
        down() { setSamples(2); bloomScale = 0.25; size(); },
        up() { setSamples(weak ? 2 : 4); bloomScale = 0.5; size(); },
      },
      baseRatio > 1
        ? { down() { renderer.setPixelRatio(1); size(); }, up() { renderer.setPixelRatio(baseRatio); size(); } }
        : { down() { bloomScale = 0.2; bloomK = 0.85; size(); }, up() { bloomScale = 0.25; bloomK = 1; size(); } },
      { down() { renderer.setPixelRatio(0.85); size(); }, up() { renderer.setPixelRatio(Math.min(baseRatio, 1)); size(); } },
      { down() { useComp = false; compT = 1; renderer.setPixelRatio(1); size(); }, up() { useComp = !!composer; compT = 0; renderer.setPixelRatio(0.85); size(); } },
    ];
    const ft = [];
    let last = performance.now(), skip = 0, calm = 0, ups = 0, slow = 0, probe = 0, calmNeed = 8;
    const trimmedMean = (arr) => {
      const s = arr.slice().sort((a, b) => a - b), n = s.length - 5;
      let sum = 0;
      for (let i = 0; i < n; i++) sum += s[i];
      return sum / n;
    };
    const frame = (now) => {
      if (dead) return;
      requestAnimationFrame(frame);
      if (!tabOn) { last = now; return; }
      /* under a pinned DOM set piece the world runs at half rate */
      const sp = setPieceOn();
      if (sp && (++skip & 1)) { last = now; return; }
      compose();
      /* never judge the GPU on a fling, a set piece, or the camera in
         flight between rooms (or just after a jump) */
      const inFlight = HOME && Math.abs(railR - Math.round(railR)) > 0.02;
      const busy = sp || inFlight || Math.abs((window.__site && window.__site.velocity) || 0) > 3;
      if (inFlight) cool = Math.max(cool, 20);
      if (cool > 0) cool--;
      else if (!busy && now > 2500) {
        ft.push(now - last);
        if (ft.length >= 90) {
          /* over 24 ms means frames are missing beats on any display
             (33 at 60 Hz, 27.8 at 72/144 Hz); 20.8 at 144 Hz is a steady
             48 fps and keeps the full look */
          const tm = trimmedMean(ft);
          ft.length = 0;
          if (probe > 0) {                                         // just stepped up: on probation
            if (tm > 24) { rungDue = rungs[tier++].down; probe = 0; calmNeed = Math.min(32, calmNeed * 2); calm = 0; slow = 0; cool = 45; }
            else if (--probe === 0) calmNeed = 8;                  // the probe held: the next climb is quick again
          } else if (tm > 24) {
            calm = 0;
            if (++slow >= 3 && tier < rungs.length) { rungDue = rungs[tier++].down; slow = 0; cool = 45; }
          } else {
            slow = 0;
            if (tier > 0 && ++calm >= calmNeed) { rungDue = rungs[--tier].up; ups++; calm = 0; probe = 2; cool = 45; }
          }
        }
      }
      last = now;
    };
    /* every program compiles in parallel in the driver BEFORE the first
       frame: drawing at once would force each one synchronously and
       freeze the page for seconds on a cold GPU cache. The red curtain
       covers the wait; a stalled driver never holds the city back. */
    govDbg = () => ({ tier, cool, calm, calmNeed, slow, probe, ups, ft: ft.length });
    let begun = false;
    const begin = () => { if (!begun) { begun = true; last = performance.now(); requestAnimationFrame(frame); } };
    if (renderer.compileAsync) {
      renderer.compileAsync(scene, camera).then(begin, begin);
      setTimeout(begin, 6000);
    } else begin();
  }

  html.classList.add('is-3d');
  window.__world = {
    page: PAGE, gpu, weak, tier: () => tier, gov: () => (govDbg ? govDbg() : null),
    station: () => +railR.toFixed(3), faces: faces.length, towers: made, palms: palmSpots.length,
    cars: CARS, burj: { x: BX, z: BZ, top: Math.round(BURJ_TOP) }, logo: () => +burjU.uReveal.value.toFixed(2),
    type: () => act.length / 4, fades: () => fadeList.map((F) => +F.a.toFixed(2)),
    proj: (x, y, z) => {
      const p = new THREE.Vector3(x, y, z).project(camera);
      return [Math.round((p.x + 1) / 2 * innerWidth), Math.round((1 - p.y) / 2 * innerHeight), +p.z.toFixed(3)];
    },
    ST, ST_PORTRAIT, ROOMS, camera, scene, three: THREE,
  };
}
