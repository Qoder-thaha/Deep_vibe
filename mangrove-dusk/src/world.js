import * as THREE from 'three';
import { RNG, fbm, clamp, smoothstep, makeCanvas, canvasTexture } from './utils.js';
import { createMangroveForest } from './mangroves.js';

export const WORLD_EXTENT = 230;
export const WATER_LEVEL = 0;
export const HEIGHT_MIN = -4;
export const HEIGHT_MAX = 6;

export const ISLANDS = [
  { cx: -58, cz: 38, rx: 30, rz: 45, rot: -.3, height: 1.7, phase: 1.2 },
  { cx: 64, cz: 28, rx: 37, rz: 29, rot: .25, height: 1.45, phase: 2.4 },
  { cx: 12, cz: -17, rx: 18, rz: 22, rot: .1, height: 2.0, phase: .2 },
  { cx: -38, cz: -61, rx: 30, rz: 26, rot: -.45, height: 1.4, phase: 4.1 },
  { cx: 78, cz: -73, rx: 38, rz: 45, rot: .2, height: 1.75, phase: 3.4 },
  { cx: -118, cz: -20, rx: 35, rz: 42, rot: .5, height: 1.6, phase: 5.1 },
  { cx: 127, cz: 88, rx: 44, rz: 30, rot: -.2, height: 1.55, phase: 1.9 },
  { cx: -97, cz: 121, rx: 39, rz: 36, rot: .6, height: 1.35, phase: 2.7 },
  { cx: 27, cz: -126, rx: 25, rz: 31, rot: -.1, height: 1.55, phase: .8 },
  { cx: -116, cz: -122, rx: 43, rz: 35, rot: .1, height: 1.7, phase: 4.7 },
  { cx: 108, cz: -148, rx: 38, rz: 30, rot: .3, height: 1.45, phase: 5.9 },
  { cx: -35, cz: 143, rx: 24, rz: 28, rot: .3, height: 1.2, phase: 3.2 },
  { cx: -23, cz: 54, rx: 11, rz: 8.5, rot: .7, height: .72, phase: 1.7 },
  { cx: 24, cz: 111, rx: 12, rz: 9, rot: -.2, height: .8, phase: 2.8 },
  { cx: 41, cz: 3, rx: 10, rz: 13, rot: .9, height: .68, phase: 4.4 },
  { cx: -3, cz: -96, rx: 9.5, rz: 11.5, rot: .2, height: .6, phase: .5 },
  // Inner islets knit the old channels into a tight, winding archipelago.
  { cx: 28, cz: 50, rx: 12, rz: 16, rot: -.15, height: 1.0, phase: 2.2 },
  { cx: -70, cz: 86, rx: 16, rz: 21, rot: .35, height: 1.15, phase: 4.8 },
  { cx: -126, cz: 54, rx: 12, rz: 22, rot: .12, height: 1.05, phase: 2.9 },
  { cx: -75, cz: -86, rx: 16, rz: 20, rot: -.3, height: 1.2, phase: 1.1 },
  { cx: 70, cz: -130, rx: 14, rz: 17, rot: .4, height: 1.05, phase: 5.6 },
  { cx: 112, cz: 20, rx: 15, rz: 21, rot: -.4, height: 1.15, phase: 3.7 },
  { cx: 30, cz: -52, rx: 11, rz: 14, rot: .2, height: 1.2, phase: 1.9 },
  { cx: 46, cz: 97, rx: 10, rz: 13, rot: -.55, height: .9, phase: 3.9 },
];

// Widen every island just enough to close the broad, empty channels while
// keeping the start channel and the tightest mangrove creeks navigable.
for (const island of ISLANDS) {
  island.rx *= 1.07;
  island.rz *= 1.07;
}

function islandDistance(isl, x, z) {
  const dx = x - isl.cx;
  const dz = z - isl.cz;
  const ca = Math.cos(isl.rot);
  const sa = Math.sin(isl.rot);
  const u = (dx * ca - dz * sa) / isl.rx;
  const v = (dx * sa + dz * ca) / isl.rz;
  const d = Math.sqrt(u * u + v * v);
  const ang = Math.atan2(v, u);
  const warp = 1 + .110 * Math.sin(ang * 3 + isl.phase) + .065 * Math.sin(ang * 5 - isl.phase * 2.3)
    + .035 * Math.cos(ang * 8 + isl.phase);
  return d / warp;
}

export function createHeightSampler() {
  return (x, z) => {
    const broad = fbm(x * .012 + 20, z * .012 - 7, 4) - .5;
    let h = -2.75 + broad * .55;

    for (const island of ISLANDS) {
      const d = islandDistance(island, x, z);
      if (d > 1.25) continue;
      const detail = (fbm(x * .085 + island.phase, z * .085 - island.phase, 3) - .5) * .34;
      const shoulder = (fbm(x * .028 - 9, z * .028 + 4, 2) - .5) * .18;
      const landHeight = island.height + detail + shoulder;
      const rise = smoothstep(1.11, .58, d);
      const islandH = -2.62 + (landHeight + 2.62) * Math.pow(rise, 1.02);
      h = Math.max(h, islandH);
    }

    const radius = Math.hypot(x, z);
    const shorelineWarp = (fbm(x * .009 + 3.3, z * .009 - 8.4, 4) - .5) * 28;
    const outer = smoothstep(158, 208, radius + shorelineWarp);
    if (outer > 0) {
      const outerH = -2.7 + outer * 7.4 + (fbm(x * .035, z * .035, 3) - .5) * 1.2 * outer;
      h = Math.max(h, outerH);
    }

    // Broad, readable bars that never trip the keel unannounced. They stay
    // clear of the cast-off lane and crest well below the hull, so a swell
    // trough cannot turn open water into a hidden handbrake.
    const shoalA = Math.exp(-(((x + 12) / 14) ** 2 + ((z - 8) / 9) ** 2));
    h = Math.max(h, -1.16 + shoalA * .34 + (fbm(x * .1, z * .1, 2) - .5) * .12);
    const shoalB = Math.exp(-(((x - 30) / 8.5) ** 2 + ((z - 70) / 6.5) ** 2));
    h = Math.max(h, -1.5 + shoalB * .58);

    return h;
  };
}

function makeSkyMaterial(sunDirection) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDirection: { value: sunDirection.clone() },
      uZenith: { value: new THREE.Color(0x173537) },
      uHorizon: { value: new THREE.Color(0xf0a878) },
      uHaze: { value: new THREE.Color(0xd08a6a) },
      uSunColor: { value: new THREE.Color(0xffd5a0) },
      uCloudDark: { value: new THREE.Color(0x463937) },
      uCloudLight: { value: new THREE.Color(0xffb886) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDirection;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uHaze;
      uniform vec3 uSunColor;
      uniform vec3 uCloudDark;
      uniform vec3 uCloudLight;
      uniform float uTime;
      varying vec3 vDirection;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = rot * p * 2.03 + 11.7;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDirection);
        float h = clamp(dir.y, -1.0, 1.0);
        float sunDot = max(dot(dir, normalize(uSunDirection)), 0.0);
        float horizon = exp(-max(h, 0.0) * 5.5);

        vec3 sky = mix(uZenith, uHorizon, pow(clamp(h * 1.55, 0.0, 1.0), 0.38));
        sky += uHaze * horizon * 0.20;

        // Layered afterglow hugging the horizon.
        float afterglow = pow(1.0 - clamp(h, 0.0, 1.0), 5.0);
        sky = mix(sky, uHaze * 1.12, afterglow * 0.22);
        sky += uSunColor * pow(sunDot, 6.0) * 0.23;
        sky += uSunColor * pow(sunDot, 48.0) * 0.55;

        // High, wispy stratus clouds, stretched toward the sun.
        if (h > -0.015) {
          vec2 cuv = dir.xz / (max(h, 0.0) + 0.19);
          cuv *= 0.72;
          cuv += vec2(uTime * 0.0024, uTime * 0.0006);
          float layers = fbm(cuv * vec2(1.15, 2.1) + 4.2);
          float wisps = fbm(cuv * vec2(4.2, 8.5) + layers * 1.8);
          float mask = smoothstep(0.48, 0.68, layers * 0.7 + wisps * 0.46);
          mask *= smoothstep(0.005, 0.09, h) * (1.0 - smoothstep(0.48, 0.9, h));
          vec3 cloud = mix(uCloudDark, uCloudLight, clamp(pow(sunDot, 2.0) * 1.4 + 0.12, 0.0, 1.0));
          float silver = smoothstep(0.64, 0.84, wisps) * pow(sunDot, 3.0);
          cloud += uSunColor * silver * 1.35;
          sky = mix(sky, cloud, mask * 0.56);
        }

        // Low haze band softens the meeting of water and sky.
        sky = mix(sky, uHaze * 0.84, smoothstep(0.055, -0.03, h) * 0.72);
        sky = mix(sky, vec3(0.028, 0.052, 0.047), smoothstep(-0.01, -0.22, h));

        float disc = smoothstep(0.99984, 0.99994, sunDot);
        sky += uSunColor * disc * 26.0;
        sky += uSunColor * pow(sunDot, 280.0) * 4.0;

        // Very faint early stars high overhead.
        float starHash = hash21(floor(dir.xz * 1300.0));
        float star = smoothstep(0.9997, 0.99996, starHash) * smoothstep(0.35, 0.7, h);
        sky += vec3(0.8, 0.9, 0.88) * star * 0.55;

        float dither = (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(sky + dither, 1.0);
      }
    `,
  });
}

function makeMudBumpTexture() {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x * .045, y * .045, 4) * .8 + fbm(x * .17, y * .17, 2) * .35;
      const v = clamp(n, 0, 1) * 255;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(canvas, { repeat: [1, 1], colorSpace: THREE.NoColorSpace, anisotropy: 8 });
}

function createTerrain(heightAt, materials) {
  const segments = 300;
  const size = WORLD_EXTENT * 2;
  const stride = segments + 1;
  const positions = new Float32Array(stride * stride * 3);
  const colors = new Float32Array(stride * stride * 3);
  const uvs = new Float32Array(stride * stride * 2);
  const indices = new Uint32Array(segments * segments * 6);
  const color = new THREE.Color();
  const rng = new RNG(9021);

  for (let iz = 0; iz < stride; iz++) {
    const z = -WORLD_EXTENT + (iz / segments) * size;
    for (let ix = 0; ix < stride; ix++) {
      const x = -WORLD_EXTENT + (ix / segments) * size;
      const h = heightAt(x, z);
      const index = iz * stride + ix;
      positions[index * 3] = x;
      positions[index * 3 + 1] = h;
      positions[index * 3 + 2] = z;
      uvs[index * 2] = x / 9;
      uvs[index * 2 + 1] = z / 9;

      const mottle = fbm(x * .16, z * .16, 3);
      const fine = fbm(x * .65 + 5, z * .65 - 3, 2);
      if (h < -1.9) {
        color.setRGB(.085, .1, .075);
      } else if (h < -.15) {
        // The lagoon bed is visible through the water now, so it needs real
        // albedo: olive sand on the bars fading into darker silt in the
        // channels, with seagrass mottling breaking up the flats.
        const bed = smoothstep(-1.9, -.15, h);
        color.setRGB(.2 + mottle * .13, .19 + mottle * .115, .11 + mottle * .05);
        color.multiplyScalar(.52 + bed * .48);
        if (fine > .56) color.lerp(new THREE.Color(.1, .14, .07), .42);
        if (mottle > .72) color.lerp(new THREE.Color(.26, .22, .14), .3);
      } else if (h < .3) {
        color.setRGB(.16 + mottle * .075, .145 + mottle * .06, .085 + mottle * .03);
        if (h < .11) color.multiplyScalar(.68);
        if (fine > .62) color.lerp(new THREE.Color(.17, .2, .095), .5);
      } else if (h < .85) {
        color.setRGB(.13 + mottle * .085, .135 + mottle * .07, .07 + mottle * .025);
        if (fine > .55) color.lerp(new THREE.Color(.19, .2, .1), .5);
      } else {
        const leaf = clamp(mottle * .7 + fine * .4, 0, 1);
        color.setRGB(.09 + leaf * .1, .105 + leaf * .09, .055 + leaf * .04);
        if (rng.next() > .8) color.lerp(new THREE.Color(.22, .14, .07), .4);
      }
      const vary = .88 + rng.next() * .22;
      colors[index * 3] = color.r * vary;
      colors[index * 3 + 1] = color.g * vary;
      colors[index * 3 + 2] = color.b * vary;
    }
  }

  let ptr = 0;
  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices[ptr++] = a; indices[ptr++] = c; indices[ptr++] = b;
      indices[ptr++] = b; indices[ptr++] = c; indices[ptr++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();

  const mudBump = makeMudBumpTexture();
  mudBump.wrapS = mudBump.wrapT = THREE.RepeatWrapping;
  materials.world.mud.bumpMap = mudBump;
  materials.world.mud.bumpScale = .18;
  materials.world.mud.roughness = .95;
  materials.world.mud.envMapIntensity = .3;

  const mesh = new THREE.Mesh(geo, materials.world.mud);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = 'Estuary mud and islands';
  return mesh;
}

function createDepthTexture(heightAt) {
  const size = 384;
  const data = new Uint8Array(size * size);
  for (let iz = 0; iz < size; iz++) {
    const z = -WORLD_EXTENT + (iz + .5) / size * WORLD_EXTENT * 2;
    for (let ix = 0; ix < size; ix++) {
      const x = -WORLD_EXTENT + (ix + .5) / size * WORLD_EXTENT * 2;
      const h = heightAt(x, z);
      const encoded = clamp((h - HEIGHT_MIN) / (HEIGHT_MAX - HEIGHT_MIN), 0, 1);
      data[iz * size + ix] = Math.round(encoded * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return { texture, size, min: HEIGHT_MIN, max: HEIGHT_MAX };
}

function createFireflies(scene, heightAt) {
  const rng = new RNG(1187);
  const count = 180;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 40) {
    attempts++;
    const island = ISLANDS[Math.floor(rng.range(0, 10))];
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(.6, 1.02);
    const ca = Math.cos(island.rot), sa = Math.sin(island.rot);
    const lx = Math.cos(a) * d * island.rx;
    const lz = Math.sin(a) * d * island.rz;
    const x = island.cx + lx * ca - lz * sa;
    const z = island.cz + lx * sa + lz * ca;
    const h = heightAt(x, z);
    if (h < .05 || h > 1.8) continue;
    positions[placed * 3] = x;
    positions[placed * 3 + 1] = h + rng.range(.5, 2.8);
    positions[placed * 3 + 2] = z;
    phases[placed] = rng.range(0, Math.PI * 2);
    sizes[placed] = rng.range(5, 14);
    placed++;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions.slice(0, placed * 3), 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases.slice(0, placed), 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes.slice(0, placed), 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) },
    },
    vertexShader: /* glsl */`
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vFade;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * .21 + aPhase * 3.1) * .35;
        p.z += cos(uTime * .17 + aPhase * 2.2) * .28;
        p.y += sin(uTime * .35 + aPhase) * .16;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixelRatio * (44.0 / max(2.0, -mv.z));
        float pulse = pow(max(0.0, sin(uTime * 1.15 + aPhase * 7.0)), 5.0);
        vFade = (.12 + pulse * .88) * smoothstep(90.0, 18.0, -mv.z);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vFade;
      void main() {
        vec2 uv = gl_PointCoord - .5;
        float r = length(uv) * 2.0;
        float alpha = smoothstep(1.0, 0.05, r);
        alpha *= alpha;
        vec3 col = mix(vec3(1.0, .46, .12), vec3(1.0, .9, .55), smoothstep(.3, 0.0, r));
        gl_FragColor = vec4(col * 2.3, alpha * vFade * .8);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

function createEnvironment(renderer, sunDirection) {
  const width = 1024, height = 512;
  const { canvas, ctx } = makeCanvas(width, height);
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height * .52);
  skyGrad.addColorStop(0, '#1e3a3b');
  skyGrad.addColorStop(.45, '#865a4b');
  skyGrad.addColorStop(.78, '#e7a06e');
  skyGrad.addColorStop(1, '#ffc28c');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height * .53);

  const waterGrad = ctx.createLinearGradient(0, height * .52, 0, height);
  waterGrad.addColorStop(0, '#9a674f');
  waterGrad.addColorStop(.18, '#56443a');
  waterGrad.addColorStop(1, '#0c211d');
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, height * .52, width, height * .48);

  const bearing = Math.atan2(sunDirection.z, sunDirection.x);
  const sunX = ((-bearing / (Math.PI * 2) + .5) % 1) * width;
  const sunY = height * .46;
  const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 180);
  glow.addColorStop(0, 'rgba(255,244,210,1)');
  glow.addColorStop(.12, 'rgba(255,200,140,.9)');
  glow.addColorStop(.5, 'rgba(255,150,90,.28)');
  glow.addColorStop(1, 'rgba(255,140,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height * .55);

  ctx.beginPath();
  ctx.ellipse(sunX, height * .47, 38, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,238,197,.95)';
  ctx.fill();

  // A dark, jagged tree line on the horizon is all the boat's varnish needs
  // to read as a real reflection.
  const rng = new RNG(504);
  ctx.fillStyle = 'rgba(12,24,20,.88)';
  ctx.beginPath();
  ctx.moveTo(0, height * .53);
  for (let x = 0; x <= width; x += 8) {
    const n = fbm(x * .025, 2.2, 3);
    const y = height * .515 - n * 33 - rng.range(0, 17);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height * .53);
  ctx.closePath();
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(texture);
  texture.dispose();
  pmrem.dispose();
  return rt.texture;
}

function createMist(scene) {
  const rng = new RNG(552);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xe8b99a) },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.545); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = .5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= .5; }
        return v;
      }
      void main() {
        vec2 uv = vUv + vec2(uTime * .0035, 0.0);
        float n = fbm(uv * vec2(3.0, 5.0) + fbm(uv * 2.0) * 2.0);
        float edge = smoothstep(0.0, .22, vUv.x) * smoothstep(1.0, .78, vUv.x);
        edge *= smoothstep(0.0, .2, vUv.y) * smoothstep(1.0, .65, vUv.y);
        float alpha = smoothstep(.45, .8, n) * edge * .13;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const group = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const island = ISLANDS[Math.floor(rng.range(0, 10))];
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(.8, 1.35);
    const geo = new THREE.PlaneGeometry(rng.range(30, 60), rng.range(9, 18));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(island.cx + Math.cos(a) * island.rx * r, rng.range(1.0, 2.8), island.cz + Math.sin(a) * island.rz * r);
    mesh.rotation.y = rng.range(0, Math.PI);
    mesh.renderOrder = 2;
    group.add(mesh);
  }
  scene.add(group);
  return { group, material };
}

export function createWorld(renderer, materials) {
  const scene = new THREE.Scene();
  const sunDirection = new THREE.Vector3(-.44, .105, -.91).normalize();
  const heightAt = createHeightSampler();

  scene.background = new THREE.Color(0xbc8469);
  scene.fog = new THREE.Fog(0xc48b6e, 58, 345);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(390, 48, 32), makeSkyMaterial(sunDirection));
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0x9db4a9, 0x453427, .98);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffbb85, 3.55);
  sun.position.copy(sunDirection).multiplyScalar(180);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.near = .5;
  sun.shadow.camera.far = 320;
  sun.shadow.camera.left = -56;
  sun.shadow.camera.right = 56;
  sun.shadow.camera.top = 56;
  sun.shadow.camera.bottom = -56;
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .035;
  sun.shadow.radius = 2.2;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x9cb8ac, 1.25);
  rim.position.set(80, 28, 110);
  scene.add(rim);

  const bounce = new THREE.DirectionalLight(0xffcda6, .5);
  bounce.position.set(-30, 14, 80);
  scene.add(bounce);

  const terrain = createTerrain(heightAt, materials);
  scene.add(terrain);

  const depth = createDepthTexture(heightAt);
  const forest = createMangroveForest(scene, materials, { heightAt, islands: ISLANDS });
  const fireflies = createFireflies(scene, heightAt);
  const mist = createMist(scene);
  const environment = createEnvironment(renderer, sunDirection);
  scene.environment = environment;
  scene.environmentIntensity = .88;

  const skyUniforms = sky.material.uniforms;
  const startPosition = new THREE.Vector3(0, 0, 80);
  const startHeading = Math.PI + .06;

  const world = {
    scene,
    sky,
    sun,
    sunDirection,
    heightAt,
    terrain,
    depthTexture: depth.texture,
    depthTextureSize: depth.size,
    depthHeightMin: depth.min,
    depthHeightMax: depth.max,
    worldExtent: WORLD_EXTENT,
    islands: ISLANDS,
    forest,
    colliders: forest.colliders,
    startPosition,
    startHeading,
    environment,
    update(time, dt, boatPosition, camera) {
      skyUniforms.uTime.value = time;
      sky.position.set(camera.position.x, 0, camera.position.z);
      forest.update(time, dt);
      fireflies.material.uniforms.uTime.value = time;
      mist.material.uniforms.uTime.value = time;
      sun.target.position.set(boatPosition.x, 0, boatPosition.z);
      sun.position.copy(sun.target.position).addScaledVector(sunDirection, 180);
      sun.target.updateMatrixWorld();
    },
  };

  return world;
}
