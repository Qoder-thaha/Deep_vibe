import * as THREE from 'three';
import { RNG, clamp, smoothstep } from './utils.js';

const WAVE_COUNT = 5;
const WAVES = [
  { amp: .155, wavelength: 13.5, speed: 1.25, angle: .68 },
  { amp: .09, wavelength: 8.2, speed: 1.4, angle: -.44 },
  { amp: .052, wavelength: 4.9, speed: 1.65, angle: 2.21 },
  { amp: .031, wavelength: 3.1, speed: 1.85, angle: -1.17 },
  { amp: .017, wavelength: 1.85, speed: 2.15, angle: .25 },
];

class WakeTrail {
  constructor(foamTexture) {
    this.maxPoints = 110;
    this.samples = [];
    this.spawnClock = 0;
    const maxVerts = this.maxPoints * 2;
    this.positions = new Float32Array(maxVerts * 3);
    this.uvs = new Float32Array(maxVerts * 2);
    this.ages = new Float32Array(maxVerts);
    this.speeds = new Float32Array(maxVerts);
    this.alpha = new Float32Array(maxVerts);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAge', new THREE.BufferAttribute(this.ages, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(this.speeds, 1).setUsage(THREE.DynamicDrawUsage));
    const indices = [];
    for (let i = 0; i < this.maxPoints - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    geo.setIndex(indices);
    geo.setDrawRange(0, 0);
    this.geometry = geo;

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uFoam: { value: foamTexture },
        uColor: { value: new THREE.Color(0xffedd5) },
      },
      vertexShader: /* glsl */`
        attribute float aAge;
        attribute float aSpeed;
        varying vec2 vUv;
        varying float vAge;
        varying float vSpeed;
        void main() {
          vUv = uv;
          vAge = aAge;
          vSpeed = aSpeed;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform sampler2D uFoam;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vAge;
        varying float vSpeed;

        void main() {
          float across = abs(vUv.x * 2.0 - 1.0);
          float fade = 1.0 - smoothstep(0.0, 9.5, vAge);
          fade *= smoothstep(0.0, .2, vAge);
          float foam1 = texture2D(uFoam, vUv * vec2(1.1, 6.8) + vec2(uTime * .005, -uTime * .022)).r;
          float foam2 = texture2D(uFoam, vUv * vec2(2.8, 12.5) + vec2(-uTime * .011, -uTime * .041)).r;
          float foam3 = texture2D(uFoam, vUv * vec2(.55, 3.3) + vec2(uTime * .002, -uTime * .009)).r;
          float foam = smoothstep(.24, .66, foam1 * .58 + foam2 * .33 + foam3 * .28);
          float arms = smoothstep(.35, .6, across) * (1.0 - smoothstep(.8, 1.0, across));
          float center = (1.0 - smoothstep(0.0, .34, across)) * .8;
          float breakup = mix(.22, 1.0, foam);
          float old = mix(1.0, .5, smoothstep(2.0, 8.8, vAge));
          float alpha = (arms * .72 + center * .42) * breakup * old * fade * smoothstep(.25, 2.2, vSpeed);
          if (alpha < .01) discard;
          vec3 col = mix(uColor * .78, uColor, foam * .85);
          gl_FragColor = vec4(col * 1.04, alpha * .72);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.name = 'Boat wake';
  }

  reset() {
    this.samples.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  update(dt, time, boat, water) {
    const speed = Math.abs(boat.speed);
    this.spawnClock += dt;
    const interval = clamp(.11 - speed * .01, .045, .11);
    if (speed > .22 && this.spawnClock > interval) {
      this.spawnClock = 0;
      const forward = new THREE.Vector3(Math.sin(boat.heading), 0, Math.cos(boat.heading));
      const stern = boat.position.clone().addScaledVector(forward, -3.25);
      const last = this.samples[0];
      if (!last || Math.hypot(last.x - stern.x, last.z - stern.z) > .25) {
        this.samples.unshift({ x: stern.x, z: stern.z, age: 0, speed, yaw: boat.heading });
        if (this.samples.length > this.maxPoints) this.samples.pop();
      }
    }

    for (const s of this.samples) s.age += dt;
    while (this.samples.length && this.samples[this.samples.length - 1].age > 10) this.samples.pop();

    const n = this.samples.length;
    if (n < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      const prev = this.samples[Math.min(i + 1, n - 1)];
      const next = this.samples[Math.max(i - 1, 0)];
      let dx = next.x - prev.x;
      let dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      const px = -dz, pz = dx;
      const width = (1.15 + s.age * 1.55 + s.speed * .18) * .5;
      const y = water.sampleHeight(s.x, s.z, time) + .13;
      const a = i * 2;
      this.positions[a * 3] = s.x + px * width;
      this.positions[a * 3 + 1] = y;
      this.positions[a * 3 + 2] = s.z + pz * width;
      this.positions[(a + 1) * 3] = s.x - px * width;
      this.positions[(a + 1) * 3 + 1] = y;
      this.positions[(a + 1) * 3 + 2] = s.z - pz * width;
      this.uvs[a * 2] = 0;
      this.uvs[a * 2 + 1] = i / (n - 1);
      this.uvs[(a + 1) * 2] = 1;
      this.uvs[(a + 1) * 2 + 1] = i / (n - 1);
      this.ages[a] = this.ages[a + 1] = s.age;
      this.speeds[a] = this.speeds[a + 1] = s.speed;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.uv.needsUpdate = true;
    this.geometry.attributes.aAge.needsUpdate = true;
    this.geometry.attributes.aSpeed.needsUpdate = true;
    this.geometry.setDrawRange(0, (n - 1) * 6);
    this.material.uniforms.uTime.value = time;
  }
}

class BowSpray {
  constructor(max = 240) {
    this.max = max;
    this.particles = [];
    this.positions = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0xfff3df) },
        uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) },
      },
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        uniform float uPixelRatio;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (16.0 / max(3.0, -mv.z)), 1.5, 30.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - .5;
          float r = length(p) * 2.0;
          float alpha = (1.0 - smoothstep(.05, 1.0, r)) * vAlpha;
          if (alpha < .012) discard;
          gl_FragColor = vec4(uColor * 1.2, alpha * .55);
        }
      `,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.name = 'Bow spray';
    this.rng = new RNG(5121);
    this.emitAccum = 0;
  }

  reset() {
    this.particles.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  emit(boat, water, amount, time) {
    const forward = new THREE.Vector3(Math.sin(boat.heading), 0, Math.cos(boat.heading));
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    for (let i = 0; i < amount; i++) {
      const side = this.rng.next() > .5 ? 1 : -1;
      const origin = boat.position.clone()
        .addScaledVector(forward, 2.65 + this.rng.range(-.1, .2))
        .addScaledVector(right, side * this.rng.range(.65, .9));
      origin.y = water.sampleHeight(origin.x, origin.z, time) + .32;
      const vel = forward.clone().multiplyScalar(boat.speed * .25 + this.rng.range(.1, .5))
        .addScaledVector(right, side * this.rng.range(.35, 1.3))
        .add(new THREE.Vector3(0, this.rng.range(.5, 1.5), 0));
      this.particles.push({
        pos: origin,
        vel,
        life: this.rng.range(.3, .75),
        age: 0,
        size: this.rng.range(7, 18),
      });
    }
    if (this.particles.length > this.max) this.particles.splice(0, this.particles.length - this.max);
  }

  update(dt, boat, water, time) {
    const targetRate = clamp((Math.abs(boat.speed) - 1.8) * 12, 0, 32);
    this.emitAccum += targetRate * dt;
    if (this.emitAccum > 1) {
      const amount = Math.min(4, Math.floor(this.emitAccum));
      this.emit(boat, water, amount, time);
      this.emitAccum -= amount;
    }

    let write = 0;
    for (const p of this.particles) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vel.y -= 3.6 * dt;
      p.vel.multiplyScalar(Math.exp(-1.1 * dt));
      p.pos.addScaledVector(p.vel, dt);
      const surface = water.sampleHeight(p.pos.x, p.pos.z, time);
      if (p.pos.y < surface - .05) continue;
      const alpha = (1 - p.age / p.life) * Math.min(1, p.age * 14);
      this.positions[write * 3] = p.pos.x;
      this.positions[write * 3 + 1] = p.pos.y;
      this.positions[write * 3 + 2] = p.pos.z;
      this.sizes[write] = p.size;
      this.alphas[write] = alpha;
      write++;
    }
    this.particles = this.particles.filter(p => p.age < p.life);
    this.geometry.setDrawRange(0, write);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.material.uniforms.uPixelRatio.value = Math.min(2, window.devicePixelRatio || 1);
  }
}

export class Water {
  constructor(renderer, world, camera, foamTexture) {
    this.renderer = renderer;
    this.world = world;
    this.camera = camera;
    this.foamTexture = foamTexture;
    this.waveUniform = WAVES.map(w => new THREE.Vector4(w.amp, w.wavelength, w.speed, w.angle));

    this.reflectionRT = new THREE.WebGLRenderTarget(1024, 576, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      samples: 0,
    });
    this.reflectionRT.texture.name = 'Water reflection';

    this.textureMatrix = new THREE.Matrix4();
    this.virtualCamera = new THREE.PerspectiveCamera();
    this.virtualCamera.matrixAutoUpdate = true;
    this.reflectorPlane = new THREE.Plane();
    this.normal = new THREE.Vector3();
    this.reflectorWorldPosition = new THREE.Vector3();
    this.cameraWorldPosition = new THREE.Vector3();
    this.rotationMatrix = new THREE.Matrix4();
    this.lookAtPosition = new THREE.Vector3(0, 0, -1);
    this.clipPlane = new THREE.Vector4();
    this.view = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.q = new THREE.Vector4();
    this.clipBias = .0015;

    this.uniforms = {
      uTime: { value: 0 },
      uCameraPosition: { value: new THREE.Vector3() },
      uSunDirection: { value: world.sunDirection.clone() },
      uSunColor: { value: new THREE.Color(0xffd2a0) },
      uDeepColor: { value: new THREE.Color(0x0a1e1a) },
      uShallowColor: { value: new THREE.Color(0x6d7452) },
      uMidColor: { value: new THREE.Color(0x1b4438) },
      uSandColor: { value: new THREE.Color(0x85734f) },
      uFogColor: { value: new THREE.Color(0xc48b6e) },
      uFogNear: { value: 58 },
      uFogFar: { value: 345 },
      uDepthMap: { value: world.depthTexture },
      uWorldExtent: { value: world.worldExtent },
      uDepthMin: { value: world.depthHeightMin },
      uDepthMax: { value: world.depthHeightMax },
      uWaves: { value: this.waveUniform },
      uSteepness: { value: .36 },
      tReflection: { value: this.reflectionRT.texture },
      uTextureMatrix: { value: this.textureMatrix },
      uBoatPosition: { value: new THREE.Vector3(0, 0, 80) },
      uBoatYaw: { value: Math.PI },
      uBoatSpeed: { value: 0 },
      uReflectionStrength: { value: .7 },
      uResolution: { value: new THREE.Vector2(1, 1) },
    };

    const geometry = new THREE.PlaneGeometry(860, 860, 260, 260);
    geometry.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */`
        #define WAVE_COUNT ${WAVE_COUNT}
        uniform float uTime;
        uniform vec4 uWaves[WAVE_COUNT];
        uniform float uSteepness;
        uniform mat4 uTextureMatrix;
        varying vec3 vWorldPosition;
        varying vec3 vNormal;
        varying vec4 vReflectionCoord;
        varying float vWaveHeight;

        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec3 displaced = vec3(0.0);
          vec3 n = vec3(0.0, 1.0, 0.0);
          for (int i = 0; i < WAVE_COUNT; i++) {
            float amp = uWaves[i].x;
            float wavelength = uWaves[i].y;
            float speed = uWaves[i].z;
            float angle = uWaves[i].w;
            float k = 6.28318530718 / wavelength;
            vec2 dir = vec2(cos(angle), sin(angle));
            float phase = k * dot(dir, world.xz) - k * speed * uTime + float(i) * 1.47;
            float s = sin(phase);
            float c = cos(phase);
            displaced.y += amp * s;
            displaced.x += dir.x * uSteepness * amp * c;
            displaced.z += dir.y * uSteepness * amp * c;
            n.x -= dir.x * k * amp * c;
            n.z -= dir.y * k * amp * c;
          }
          world.xyz += displaced;
          vWorldPosition = world.xyz;
          vNormal = normalize(n);
          vWaveHeight = displaced.y;
          vReflectionCoord = uTextureMatrix * world;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform vec3 uCameraPosition;
        uniform vec3 uSunDirection;
        uniform vec3 uSunColor;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uMidColor;
        uniform vec3 uSandColor;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform sampler2D uDepthMap;
        uniform float uWorldExtent;
        uniform float uDepthMin;
        uniform float uDepthMax;
        uniform sampler2D tReflection;
        uniform float uReflectionStrength;
        uniform vec3 uBoatPosition;
        uniform float uBoatYaw;
        uniform float uBoatSpeed;

        varying vec3 vWorldPosition;
        varying vec3 vNormal;
        varying vec4 vReflectionCoord;
        varying float vWaveHeight;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = .52;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = p * 2.06 + 7.1;
            a *= .5;
          }
          return v;
        }

        void main() {
          vec3 viewDir = normalize(uCameraPosition - vWorldPosition);
          vec2 p = vWorldPosition.xz;
          float t = uTime;
          float distanceToCamera = length(uCameraPosition - vWorldPosition);

          // Fine wind-chop normals layered over the geometric swell.
          vec2 g = vec2(0.0);
          g += vec2(cos(p.x * 2.05 + p.y * .8 + t * 1.21), cos(p.y * 1.75 - p.x * .55 - t * 1.44)) * .038;
          g += vec2(cos(p.x * 4.8 - p.y * 3.1 + t * 1.76), cos(p.y * 4.1 + p.x * 1.7 - t * 1.93)) * .018;
          g += vec2(cos(p.x * 9.4 + p.y * 6.2 + t * 2.4), cos(p.y * 8.5 - p.x * 4.7 - t * 2.7)) * .0075;
          vec3 n = normalize(vNormal + vec3(g.x, 0.0, g.y));

          vec2 duv = (p + uWorldExtent) / (2.0 * uWorldExtent);
          float inside = step(0.0, duv.x) * step(duv.x, 1.0) * step(0.0, duv.y) * step(duv.y, 1.0);
          float encoded = texture2D(uDepthMap, clamp(duv, vec2(0.001), vec2(.999))).r;
          float terrainHeight = mix(uDepthMin, uDepthMax, encoded);
          terrainHeight = mix(-3.5, terrainHeight, inside);
          float depth = max(0.001, -terrainHeight);
          float depthNorm = 1.0 - exp(-depth * .48);

          // The surface film thins over the bars and closes up over the
          // channels, so the bed reads as colour and relief before the keel
          // ever reaches it. Open water stays dark and reflective.
          float clarity = smoothstep(.1, 1.5, depth);
          float alpha = mix(.38, .93, clarity);

          vec3 body = mix(uShallowColor, uMidColor, smoothstep(.0, .7, depthNorm));
          body = mix(body, uDeepColor, smoothstep(.42, 1.0, depthNorm));
          body += uShallowColor * pow(1.0 - clamp(depthNorm, 0.0, 1.0), 5.0) * .1;
          float mottle = fbm(p * .17 + vec2(t * .015, -t * .011));
          float micro = fbm(p * 1.5 + vec2(t * .035, -t * .026));
          body *= .8 + mottle * .34 + micro * .1;
          float sandiness = smoothstep(1.35, .08, depth) * (.38 + mottle * .24);
          body = mix(body, uSandColor, sandiness * .3);

          // Caustics: two drifting noise fields interfere into fine, faint
          // filaments over the shallows only.
          float causticA = fbm(p * 2.6 + vec2(t * .18, -t * .14) + mottle);
          float causticB = fbm(p * 3.3 - vec2(t * .12, -t * .1) + 3.7);
          float caustic = pow(clamp(1.0 - abs(causticA - causticB) * 4.6, 0.0, 1.0), 3.0);
          caustic *= smoothstep(1.7, .25, depth) * smoothstep(.05, .32, depth);
          float rippleLight = clamp(dot(n, normalize(vec3(-.35, .62, .7))), 0.0, 1.0);
          body += uFogColor * rippleLight * (0.028 + depthNorm * .024);
          body += uShallowColor * smoothstep(.02, .22, vWaveHeight) * .045;
          body += uSunColor * smoothstep(.12, .28, vWaveHeight) * pow(max(dot(normalize(vec3(uSunDirection.x, 0.0, uSunDirection.z)), normalize(vec3(-viewDir.x, 0.0, -viewDir.z))), 0.0), 5.0) * .045;

          // Planar reflection, softened into the chop so tree lines do not read as hard cards.
          vec2 ruv = vReflectionCoord.xy / vReflectionCoord.w;
          vec2 distort = n.xz * (0.030 + 0.024 * (1.0 - clamp(viewDir.y, 0.0, 1.0)));
          vec2 base = ruv + distort;
          vec2 spread = vec2(.006, .0095);
          vec3 reflection = texture2D(tReflection, clamp(base, vec2(.002), vec2(.998))).rgb * .42;
          reflection += texture2D(tReflection, clamp(base + vec2(spread.x, 0.0), vec2(.002), vec2(.998))).rgb * .145;
          reflection += texture2D(tReflection, clamp(base - vec2(spread.x, 0.0), vec2(.002), vec2(.998))).rgb * .145;
          reflection += texture2D(tReflection, clamp(base + vec2(0.0, spread.y), vec2(.002), vec2(.998))).rgb * .145;
          reflection += texture2D(tReflection, clamp(base - vec2(0.0, spread.y), vec2(.002), vec2(.998))).rgb * .145;
          reflection = mix(reflection, reflection * vec3(.78, .9, .82), .48) * .84;
          float fresnel = 0.03 + 0.9 * pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 4.4);
          fresnel *= uReflectionStrength;
          vec3 color = mix(body, reflection, fresnel);
          color += uSunColor * caustic * (.02 + (1.0 - alpha) * .16);
          // A warm sand lift marks the bars even when the water surface is
          // too choppy to read the bed directly.
          color = mix(color, uSandColor, smoothstep(1.1, .35, depth) * .14);
          // Reflections are a surface effect and must hide the bed behind them.
          alpha = clamp(alpha + fresnel * .85, 0.0, .985);

          // Warm sheen, broad reflection of the sun and crisp glitter.
          vec3 halfDir = normalize(uSunDirection + viewDir);
          float NdotH = max(dot(n, halfDir), 0.0);
          color += uSunColor * (pow(NdotH, 380.0) * .38 + pow(NdotH, 1400.0) * 1.7);
          float glitter = step(.88, hash21(floor(p * 150.0) + floor(t * 11.0)));
          glitter *= pow(NdotH, 180.0) * 1.7 * smoothstep(45.0, 7.0, distanceToCamera);
          color += uSunColor * glitter;

          // The hull's shadow belongs to the moving surface, not to a flat
          // decal: it rides the swell under her. With the sun this low the
          // silhouette is not an offset blob — the shadow is a projection
          // stretched along the sun's ground direction, whatever the hull's
          // heading, with a wide freeboard shadow near the waterline and a
          // longer, narrower streak running out from the cabin.
          vec2 fwd = vec2(sin(uBoatYaw), cos(uBoatYaw));
          vec2 right = vec2(fwd.y, -fwd.x);
          vec2 delta = p - uBoatPosition.xz;
          vec2 local = vec2(dot(delta, right), dot(delta, fwd));
          vec2 sunFlat = normalize(uSunDirection.xz + vec2(1e-5, 0.0));
          vec2 castDir = vec2(dot(-sunFlat, right), dot(-sunFlat, fwd));
          vec2 castSide = vec2(castDir.y, -castDir.x);
          float along = dot(local, castDir);
          float across = dot(local, castSide);

          // Shadow length grows as the sun drops; six degrees of elevation
          // throws the cabin's shadow well beyond the bow.
          float sunUp = max(uSunDirection.y, .06);
          float castLen = clamp(1.7 * length(uSunDirection.xz) / sunUp, 8.0, 24.0);
          float nearCast = exp(-across * across / (3.4 * 3.4) * 1.7)
            * smoothstep(-4.6, 1.2, along)
            * smoothstep(castLen * .62, castLen * .18, along);
          float farWidth = 1.4 + along * .085;
          float farCast = exp(-across * across / (farWidth * farWidth) * 2.2)
            * smoothstep(-3.4, 2.2, along)
            * smoothstep(castLen, castLen * .34, along);
          float contactShadow = exp(-pow(length(vec2(local.x / 3.0, local.y / 5.6)), 2.0) * 1.7);
          float boatShadow = contactShadow * .4 + nearCast * .24 + farCast * .17;
          boatShadow *= .84 + .16 * fbm(p * 3.4 + vec2(t * .35, -t * .3));
          boatShadow = clamp(boatShadow, 0.0, .6);
          color *= 1.0 - boatShadow;

          // Shoreline foam with a slow breathing waterline.
          float shore = 1.0 - smoothstep(.03, .82, depth);
          float foamNoise = fbm(p * 1.25 + vec2(t * .03, -t * .023));
          float fineNoise = noise(p * 4.2 - vec2(t * .15, t * .11));
          float lapping = sin(depth * 15.0 - t * 1.75 + foamNoise * 5.0) * .5 + .5;
          float lace = smoothstep(.56, .79, foamNoise * .62 + fineNoise * .2 + lapping * .32);
          float foam = shore * lace * smoothstep(.0, .08, depth) * .6;
          foam += smoothstep(.1, .35, depth) * smoothstep(.8, .4, depth) * smoothstep(.8, .94, fineNoise) * .1;
          // Foam is whitewater, not a tint, so it lifts the surface alpha too.
          float foamMask = clamp(foam * .9, 0.0, .8);
          color = mix(color, mix(uShallowColor, uSunColor, .58), foamMask * .62);
          alpha = max(alpha, foamMask);

          // Creamy churn around the hull at speed.
          float ellipse = length(vec2(local.x / 1.6, local.y / 4.2));
          float hullFoam = smoothstep(1.0, .93, ellipse) * smoothstep(.82, .98, ellipse);
          hullFoam *= smoothstep(.4, 2.2, uBoatSpeed);
          float upwell = exp(-length(local - vec2(0.0, -3.5)) * 2.4) * smoothstep(.3, 1.4, uBoatSpeed);
          hullFoam += upwell * .5;
          float churnNoise = smoothstep(.38, .75, fbm(p * 2.1 + vec2(t * .2, -t * .17)));
          float churn = clamp(hullFoam * churnNoise, 0.0, 1.0);
          color = mix(color, uSunColor * 1.1, churn * .52);
          alpha = max(alpha, churn * .55);

          // A last touch of atmosphere unifies water, islands and sky.
          float fogFactor = smoothstep(uFogNear, uFogFar, distanceToCamera);
          color = mix(color, uFogColor, fogFactor);
          alpha = mix(alpha, 1.0, fogFactor);

          gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
        }
      `,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'Estuary water';
    this.mesh.position.y = 0;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;

    this.wake = new WakeTrail(foamTexture);
    this.spray = new BowSpray();
    this.sceneRefs = null;
    this._lastTime = 0;
    this._camera = camera;
    this.resize();
  }

  addToScene(scene) {
    this.sceneRefs = scene;
    scene.add(this.mesh);
    scene.add(this.wake.mesh);
    scene.add(this.spray.points);
  }

  resize() {
    const drawing = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const width = Math.max(320, Math.min(1280, Math.floor(drawing.x * .55)));
    const height = Math.max(200, Math.min(800, Math.floor(drawing.y * .55)));
    this.reflectionRT.setSize(width, height);
    this.uniforms.uResolution.value.set(drawing.x, drawing.y);
    this.wake.material.uniforms.uTime.value = this._lastTime;
    this.spray.material.uniforms.uPixelRatio.value = Math.min(2, window.devicePixelRatio || 1);
  }

  sampleHeight(x, z, time) {
    let h = 0;
    for (let i = 0; i < WAVES.length; i++) {
      const w = WAVES[i];
      const k = Math.PI * 2 / w.wavelength;
      h += w.amp * Math.sin(k * (Math.cos(w.angle) * x + Math.sin(w.angle) * z) - k * w.speed * time + i * 1.47);
    }
    return h;
  }

  sampleNormal(x, z, time, target = new THREE.Vector3()) {
    let nx = 0, nz = 0;
    for (let i = 0; i < WAVES.length; i++) {
      const w = WAVES[i];
      const k = Math.PI * 2 / w.wavelength;
      const dx = Math.cos(w.angle), dz = Math.sin(w.angle);
      const phase = k * (dx * x + dz * z) - k * w.speed * time + i * 1.47;
      const c = Math.cos(phase);
      nx -= dx * k * w.amp * c;
      nz -= dz * k * w.amp * c;
    }
    return target.set(nx, 1, nz).normalize();
  }

  update(time, dt, camera, boat) {
    this._lastTime = time;
    this._camera = camera;
    const uniforms = this.uniforms;
    uniforms.uTime.value = time;
    uniforms.uCameraPosition.value.copy(camera.position);
    uniforms.uBoatPosition.value.copy(boat.position);
    uniforms.uBoatYaw.value = boat.heading;
    uniforms.uBoatSpeed.value = Math.abs(boat.speed);
    this.wake.update(dt, time, boat, this);
    this.spray.update(dt, boat, this, time);
  }

  renderReflection(renderer, scene, camera) {
    if (!this.mesh.visible) return;
    this._reflectionTick = (this._reflectionTick || 0) + 1;
    if (this._reflectionTick % 2 === 0) return;
    camera.updateMatrixWorld();
    this.mesh.updateMatrixWorld();

    this.reflectorWorldPosition.setFromMatrixPosition(this.mesh.matrixWorld);
    this.cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    // The plane's -90° X rotation is baked into the geometry, so the mesh matrix is identity.
    this.normal.set(0, 1, 0);

    this.view.subVectors(this.reflectorWorldPosition, this.cameraWorldPosition);
    if (this.view.dot(this.normal) > 0) return;
    this.view.reflect(this.normal).negate().add(this.reflectorWorldPosition);

    this.rotationMatrix.extractRotation(camera.matrixWorld);
    this.lookAtPosition.set(0, 0, -1);
    this.lookAtPosition.applyMatrix4(this.rotationMatrix);
    this.lookAtPosition.add(this.cameraWorldPosition);

    this.target.subVectors(this.reflectorWorldPosition, this.lookAtPosition);
    this.target.reflect(this.normal).negate().add(this.reflectorWorldPosition);

    this.virtualCamera.position.copy(this.view);
    this.virtualCamera.up.set(0, 1, 0);
    this.virtualCamera.up.applyMatrix4(this.rotationMatrix);
    this.virtualCamera.up.reflect(this.normal);
    this.virtualCamera.lookAt(this.target);
    this.virtualCamera.far = camera.far;
    this.virtualCamera.near = camera.near;
    this.virtualCamera.updateMatrixWorld();
    this.virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    this.textureMatrix.set(
      .5, 0, 0, .5,
      0, .5, 0, .5,
      0, 0, .5, .5,
      0, 0, 0, 1
    );
    this.textureMatrix.multiply(this.virtualCamera.projectionMatrix);
    this.textureMatrix.multiply(this.virtualCamera.matrixWorldInverse);

    this.reflectorPlane.setFromNormalAndCoplanarPoint(this.normal, this.reflectorWorldPosition);
    this.reflectorPlane.applyMatrix4(this.virtualCamera.matrixWorldInverse);
    this.clipPlane.set(this.reflectorPlane.normal.x, this.reflectorPlane.normal.y, this.reflectorPlane.normal.z, this.reflectorPlane.constant);
    const pm = this.virtualCamera.projectionMatrix;
    this.q.x = (Math.sign(this.clipPlane.x) + pm.elements[8]) / pm.elements[0];
    this.q.y = (Math.sign(this.clipPlane.y) + pm.elements[9]) / pm.elements[5];
    this.q.z = -1.0;
    this.q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    this.clipPlane.multiplyScalar(2.0 / this.clipPlane.dot(this.q));
    pm.elements[2] = this.clipPlane.x;
    pm.elements[6] = this.clipPlane.y;
    pm.elements[10] = this.clipPlane.z + 1.0 - this.clipBias;
    pm.elements[14] = this.clipPlane.w;

    const previousTarget = renderer.getRenderTarget();
    const previousXr = renderer.xr.enabled;
    const previousAutoClear = renderer.autoClear;
    this.mesh.visible = false;
    this.wake.mesh.visible = false;
    this.spray.points.visible = false;
    if (this.excludeFromReflection) {
      for (const obj of this.excludeFromReflection) obj.visible = false;
    }

    renderer.xr.enabled = false;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.reflectionRT);
    renderer.clear();
    renderer.render(scene, this.virtualCamera);

    if (this.excludeFromReflection) {
      for (const obj of this.excludeFromReflection) obj.visible = true;
    }
    this.mesh.visible = true;
    this.wake.mesh.visible = true;
    this.spray.points.visible = true;
    renderer.setRenderTarget(previousTarget);
    renderer.xr.enabled = previousXr;
    renderer.autoClear = previousAutoClear;
  }
}
