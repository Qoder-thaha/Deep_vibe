import * as THREE from 'three';
import { RNG, lerp, clamp, smoothstep, GeoBuilder } from './utils.js';

function curvePoints(control, count) {
  const curve = new THREE.CatmullRomCurve3(control, false, 'catmullrom', .45);
  return curve.getPoints(count);
}

function addLimb(builder, from, to, startRadius, endRadius, bend, rng, radial = 5, samples = 6) {
  const mid = from.clone().lerp(to, .5);
  mid.x += bend.x + rng.range(-.02, .02);
  mid.y += bend.y;
  mid.z += bend.z + rng.range(-.02, .02);
  const points = curvePoints([from, mid, to], samples);
  const radii = points.map((_, i) => lerp(startRadius, endRadius, Math.pow(i / (points.length - 1), .85)));
  builder.addTube(points, radii, radial,
    new THREE.Color(0xe2d4c4),
    new THREE.Color(0xb19c87));
  return to;
}

function addRoot(builder, angle, radiusOut, startHeight, rng) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const startR = rng.range(.02, .055);
  const start = new THREE.Vector3(ca * startR, startHeight, sa * startR);
  const end = new THREE.Vector3(ca * radiusOut, -.07, sa * radiusOut);
  const knee = new THREE.Vector3(ca * radiusOut * .55, startHeight * .92 + rng.range(.02, .10), sa * radiusOut * .55);
  const low = new THREE.Vector3(ca * radiusOut * .88, .07, sa * radiusOut * .88);
  const points = curvePoints([start, knee, low, end], 8);
  const radii = points.map((_, i) => lerp(rng.range(.034, .052), .007, i / (points.length - 1)));
  builder.addTube(points, radii, rng.next() > .55 ? 5 : 4,
    new THREE.Color(0xdacbbe),
    new THREE.Color(0xa28d78));
}

function leafTint(rng, sunlit = true) {
  const palettes = [
    [0.94, 0.97, 0.83],
    [1.0, 0.93, 0.78],
    [0.83, 0.9, 0.76],
    [1.0, 0.84, 0.68],
  ];
  const p = palettes[Math.floor(rng.next() * palettes.length)];
  const v = rng.range(.6, 1.05);
  return new THREE.Color(p[0] * v, p[1] * v, p[2] * v);
}

function generateArchetype(seed, { style = 'rhizophora', detailed = true } = {}) {
  const rng = new RNG(seed);
  const bark = new GeoBuilder();
  const leaves = new GeoBuilder();
  const anchors = [];
  const leafCount = detailed ? 194 : 54;
  const radial = detailed ? 5 : 4;
  const rootCount = style === 'avicennia' ? 6 : Math.floor(rng.range(8, 12));
  const stiltHeight = rng.range(.28, .44);

  // Flared base and primary trunks.
  const stemCount = style === 'rhizophora' ? (rng.next() > .65 ? 2 : 1) : 1;
  for (let s = 0; s < stemCount; s++) {
    const a = rng.range(0, Math.PI * 2);
    const lean = s === 0 ? rng.range(.01, .07) : rng.range(.14, .22);
    const bx = Math.cos(a) * lean * .2;
    const bz = Math.sin(a) * lean * .2;
    const base = new THREE.Vector3(bx, -.08, bz);
    const mid = new THREE.Vector3(bx + Math.cos(a) * lean * .45, stiltHeight * .65, bz + Math.sin(a) * lean * .45);
    const splitPoint = new THREE.Vector3(bx + Math.cos(a) * lean, rng.range(.54, .68), bz + Math.sin(a) * lean);
    const pts = curvePoints([base, mid, splitPoint], detailed ? 7 : 5);
    const radii = pts.map((_, i) => lerp(rng.range(.115, .15), rng.range(.052, .075), i / (pts.length - 1)));
    bark.addTube(pts, radii, radial, new THREE.Color(0xe8d9cb), new THREE.Color(0xb7a08a));

    // Smooth root flare.
    bark.addTube(
      curvePoints([
        new THREE.Vector3(bx, -.09, bz),
        new THREE.Vector3(bx, .05, bz),
        new THREE.Vector3(bx, stiltHeight * .45, bz),
      ], 4),
      [.15, .13, .085], Math.max(4, radial - 1),
      new THREE.Color(0xcdbba9), new THREE.Color(0xaa9580)
    );

    const limbCount = style === 'avicennia' ? 3 : Math.floor(rng.range(3, 5));
    const limbBases = [splitPoint];
    for (let l = 0; l < limbCount; l++) {
      const angle = (l / limbCount) * Math.PI * 2 + rng.range(-.4, .4) + a;
      const spread = style === 'avicennia' ? rng.range(.27, .43) : rng.range(.2, .36);
      const end = new THREE.Vector3(
        splitPoint.x + Math.cos(angle) * spread,
        splitPoint.y + rng.range(.2, .35),
        splitPoint.z + Math.sin(angle) * spread
      );
      const bend = new THREE.Vector3(Math.cos(angle) * .06, rng.range(.05, .1), Math.sin(angle) * .06);
      addLimb(bark, splitPoint, end, rng.range(.038, .055), rng.range(.012, .019), bend, rng, radial, detailed ? 6 : 4);
      anchors.push({ p: end, size: rng.range(.16, .24) });

      if (detailed && style === 'rhizophora' && rng.next() > .32) {
        const from = splitPoint.clone().lerp(end, rng.range(.5, .88));
        const foot = new THREE.Vector3(from.x + rng.range(-.09, .09), rng.range(-.05, .03), from.z + rng.range(-.09, .09));
        const hang = curvePoints([
          from,
          new THREE.Vector3(from.x + rng.range(-.04, .04), lerp(from.y, foot.y, .52), from.z + rng.range(-.04, .04)),
          foot,
        ], 4);
        bark.addTube(hang, hang.map((_, i) => lerp(.009, .0035, i / (hang.length - 1))), 3,
          new THREE.Color(0xd6c3b0), new THREE.Color(0x9c8570));
      }

      const subCount = detailed ? Math.floor(rng.range(2, 4)) : 1;
      for (let b = 0; b < subCount; b++) {
        const subAngle = angle + rng.range(-.85, .85);
        const basePoint = splitPoint.clone().lerp(end, rng.range(.45, .72));
        const subEnd = new THREE.Vector3(
          basePoint.x + Math.cos(subAngle) * rng.range(.1, .22),
          basePoint.y + rng.range(.1, .2),
          basePoint.z + Math.sin(subAngle) * rng.range(.1, .22)
        );
        addLimb(bark, basePoint, subEnd, rng.range(.016, .027), rng.range(.006, .01),
          new THREE.Vector3(Math.cos(subAngle) * .03, rng.range(.02, .07), Math.sin(subAngle) * .03),
          rng, Math.max(3, radial - 1), detailed ? 5 : 3);
        anchors.push({ p: subEnd, size: rng.range(.12, .2) });
      }
    }

    if (detailed) {
      // Leafy low limbs grow from the trunk, so every spray has wood under it.
      const lowCount = style === 'rhizophora' ? 3 : 2;
      for (let l = 0; l < lowCount; l++) {
        const lowAngle = (l / lowCount) * Math.PI * 2 + rng.range(-.5, .5) + a;
        const lowReach = rng.range(.2, .34);
        const from = new THREE.Vector3(
          bx + Math.cos(lowAngle) * .045,
          stiltHeight + rng.range(.02, .16),
          bz + Math.sin(lowAngle) * .045
        );
        const tip = new THREE.Vector3(
          from.x + Math.cos(lowAngle) * lowReach,
          from.y + rng.range(.07, .16),
          from.z + Math.sin(lowAngle) * lowReach
        );
        addLimb(bark, from, tip, rng.range(.014, .021), rng.range(.004, .008),
          new THREE.Vector3(Math.cos(lowAngle) * .035, .01, Math.sin(lowAngle) * .035), rng, 4, 5);
        anchors.push({ p: tip, size: rng.range(.12, .17) });
        for (let k = 0; k < 2; k++) {
          const basePoint = from.clone().lerp(tip, rng.range(.4, .82));
          const twigAngle = lowAngle + rng.range(-.75, .75);
          const twigEnd = new THREE.Vector3(
            basePoint.x + Math.cos(twigAngle) * rng.range(.06, .13),
            basePoint.y + rng.range(.05, .13),
            basePoint.z + Math.sin(twigAngle) * rng.range(.06, .13)
          );
          addLimb(bark, basePoint, twigEnd, rng.range(.006, .011), .003,
            new THREE.Vector3(0, .012, 0), rng, 3, 4);
          anchors.push({ p: twigEnd, size: rng.range(.09, .14) });
        }
      }
    }

    // A central crown so the canopy never reveals a hole from above.
    anchors.push({
      p: new THREE.Vector3(splitPoint.x + rng.range(-.06, .06), splitPoint.y + rng.range(.15, .27), splitPoint.z + rng.range(-.06, .06)),
      size: rng.range(.2, .3),
    });

    if (detailed) {
      // Epicormic sprays close the bare gap between the stilt roots and crown.
      const sprayAngle = rng.range(0, Math.PI * 2);
      anchors.push({
        p: new THREE.Vector3(
          bx + Math.cos(sprayAngle) * rng.range(.12, .24),
          stiltHeight + rng.range(.16, .34),
          bz + Math.sin(sprayAngle) * rng.range(.12, .24)
        ),
        size: rng.range(.1, .16),
      });
    }
  }

  for (let r = 0; r < rootCount; r++) {
    const angle = (r / rootCount) * Math.PI * 2 + rng.range(-.24, .24) + (style === 'avicennia' ? .3 : 0);
    addRoot(bark, angle, rng.range(style === 'avicennia' ? .18 : .24, style === 'avicennia' ? .3 : .43), rng.range(stiltHeight * .75, stiltHeight), rng);
  }

  if (style === 'avicennia') {
    // Pencil roots around the trunk collar.
    for (let i = 0; i < (detailed ? 22 : 8); i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(.08, .28);
      const h = rng.range(.08, .25);
      const p = new THREE.Vector3(Math.cos(a) * r, h / 2 - .02, Math.sin(a) * r);
      bark.addTube([new THREE.Vector3(p.x, -.05, p.z), new THREE.Vector3(p.x, h, p.z)], [.009, .003], 3,
        new THREE.Color(0xb4a18b), new THREE.Color(0x93806c));
    }
  }

  // Fill the canopy with crossed leaf-cluster cards. Each sample gets a
  // perpendicular mate so crowns read as volumes instead of flat plates.
  const perAnchor = Math.max(1, Math.floor(leafCount / Math.max(1, anchors.length * 2)));
  for (const anchor of anchors) {
    const count = detailed ? perAnchor + Math.floor(rng.range(0, 3)) : perAnchor;
    for (let i = 0; i < count; i++) {
      const center = anchor.p.clone();
      center.x += rng.range(-.14, .14);
      center.y += rng.range(-.1, .13);
      center.z += rng.range(-.14, .14);
      const size = anchor.size * rng.range(.7, 1.15);
      const width = size * rng.range(1.05, 1.68);
      const height = size * rng.range(1.08, 1.82);
      const rotation = rng.range(0, Math.PI * 2);
      const tilt = rng.range(-1.05, 1.05);
      const color = leafTint(rng);
      leaves.addCard(center, width, height, rotation, color, tilt, rng.range(.88, 1));
      leaves.addCard(
        center.clone().add(new THREE.Vector3(rng.range(-.03, .03), rng.range(-.03, .03), rng.range(-.03, .03))),
        width * rng.range(.78, .94), height * rng.range(.78, .94),
        rotation + Math.PI / 2 + rng.range(-.22, .22), color,
        clamp(-tilt * .8 + rng.range(-.24, .24), -1.1, 1.1), rng.range(.88, 1)
      );
    }
  }

  return {
    bark: bark.build(),
    leaves: leaves.vertexCount ? leaves.build() : null,
    rootRadius: style === 'avicennia' ? .24 : .3,
  };
}

function generateDeadTree(seed) {
  const rng = new RNG(seed);
  const bark = new GeoBuilder();
  const base = new THREE.Vector3();
  const top = new THREE.Vector3(rng.range(-.04, .04), rng.range(.5, .7), rng.range(-.04, .04));
  addLimb(bark, base, top, .10, .04, new THREE.Vector3(rng.range(-.08, .08), .04, rng.range(-.08, .08)), rng, 5, 7);
  for (let i = 0; i < 5; i++) {
    const a = rng.range(0, Math.PI * 2);
    const from = top.clone().lerp(base, rng.range(.05, .5));
    const end = new THREE.Vector3(Math.cos(a) * rng.range(.16, .37), from.y + rng.range(.12, .28), Math.sin(a) * rng.range(.16, .37));
    addLimb(bark, from, end, .03, .006, new THREE.Vector3(0, .03, 0), rng, 4, 4);
  }
  for (let i = 0; i < 5; i++) {
    addRoot(bark, i / 5 * Math.PI * 2 + rng.range(-.2, .2), rng.range(.18, .35), rng.range(.2, .4), rng);
  }
  return { bark: bark.build(), leaves: null, rootRadius: .28 };
}

function createFernGeometry() {
  const g = new GeoBuilder();
  const c = new THREE.Color(1, 1, 1);
  const center = new THREE.Vector3(0, .52, 0);
  g.addCard(center, 1.2, 1.05, 0, c, -.12);
  g.addCard(center.clone().setY(.48), 1.15, 1.0, Math.PI * .5, c, .14);
  return g.build();
}

function createShrubGeometry() {
  const g = new GeoBuilder();
  const rng = new RNG(1207);
  const c = new THREE.Color(1, 1, 1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rng.range(-.26, .26);
    const r = rng.range(.04, .18);
    const h = rng.range(.3, .68);
    g.addCard(
      new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r),
      rng.range(.5, .82), rng.range(.55, .92),
      a + Math.PI * .5, c, rng.range(-.24, .24)
    );
  }
  g.addCard(new THREE.Vector3(0, .58, 0), .88, .9, .3, c, -.05);
  return g.build();
}

function createBirds(scene) {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: 0x1c221c, side: THREE.DoubleSide, fog: true });
  const bodyGeo = new THREE.ConeGeometry(.11, .85, 5);
  bodyGeo.rotateX(Math.PI / 2);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, .12, -.95, .02, -.18, 0, 0, -.24,
    0, 0, .12, .95, .02, -.18, 0, 0, -.24,
  ], 3));
  wingGeo.computeVertexNormals();
  const birds = [];
  for (let i = 0; i < 15; i++) {
    const b = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, material);
    const left = new THREE.Mesh(wingGeo, material);
    const right = new THREE.Mesh(wingGeo, material);
    right.scale.x = -1;
    b.add(body, left, right);
    const scale = i < 3 ? .75 : .6;
    b.scale.setScalar(scale);
    group.add(b);
    birds.push({
      g: b,
      left,
      right,
      radius: 46 + i * 3.7,
      height: 24 + Math.floor(i / 5) * 8 + (i % 3) * 3,
      phase: i * 1.7 + (i < 3 ? .3 : 0),
      speed: .035 + (i % 4) * .006,
      centerX: -48 + (i % 5) * 28,
      centerZ: -80 + (i % 3) * 15,
      flap: i % 3 ? 5.4 : 3.8,
      offset: i * 1.3,
    });
  }
  group.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  scene.add(group);
  return birds;
}

export function createMangroveForest(scene, materials, world) {
  const { heightAt, islands } = world;
  const group = new THREE.Group();
  group.name = 'Mangrove Forest';
  scene.add(group);

  const rng = new RNG(70211);
  const wind = { value: 0 };
  const leafMat = materials.world.leaf;
  const leafFarMat = materials.world.leafFar;
  const fernMat = materials.world.fern;

  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = `uniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         vec3 windBase = instanceMatrix[3].xyz;
       #else
         vec3 windBase = vec3(0.0);
       #endif
       float windPhase = uWind * 0.72 + windBase.x * 0.11 + windBase.z * 0.085;
       float gust = sin(windPhase) * 0.7 + sin(windPhase * 2.37 + position.y * 3.1) * 0.3;
       transformed.x += gust * 0.022 * smoothstep(0.2, 1.0, position.y);
       transformed.z += cos(windPhase * 0.86) * 0.014 * smoothstep(0.2, 1.0, position.y);
      `
    );
  };
  leafMat.customProgramCacheKey = () => 'mangrove-leaves-wind';

  fernMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = `uniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float fw = sin(uWind * 1.3 + position.x * 2.0 + position.z) * 0.018;
       transformed.x += fw * max(0.0, position.y);`
    );
  };
  fernMat.customProgramCacheKey = () => 'fern-wind';

  const nearTypes = [
    generateArchetype(101, { style: 'rhizophora', detailed: true }),
    generateArchetype(207, { style: 'rhizophora', detailed: true }),
    generateArchetype(319, { style: 'rhizophora', detailed: true }),
    generateArchetype(433, { style: 'avicennia', detailed: true }),
    generateArchetype(509, { style: 'avicennia', detailed: true }),
    generateDeadTree(641),
  ];
  const farTypes = [
    generateArchetype(811, { style: 'rhizophora', detailed: false }),
    generateArchetype(877, { style: 'avicennia', detailed: false }),
    generateDeadTree(929),
  ];

  const instances = nearTypes.map(() => []);
  const farInstances = farTypes.map(() => []);
  const colliders = [];
  const treeData = [];
  const rootBosses = [];
  const occupied = new Map();
  const CELL = 8;

  const seatHeight = (x, z, scale, isFar) => {
    const spread = Math.min(3.3, Math.max(.7, scale * .28));
    const samples = isFar ? 3 : 6;
    let low = heightAt(x, z);
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * Math.PI * 2 + .7;
      low = Math.min(low, heightAt(x + Math.cos(a) * spread, z + Math.sin(a) * spread));
    }
    return low - .04 - scale * .02;
  };

  const fits = (x, z, scale, isFar = false) => {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const bucket = occupied.get(`${ix},${iz}`);
        if (!bucket) continue;
        for (const other of bucket) {
          const dense = isFar || other.isFar ? .2 : .29;
          const minDist = dense * (scale + other.scale) + (isFar ? .1 : .32);
          if ((other.x - x) ** 2 + (other.z - z) ** 2 < minDist * minDist) return false;
        }
      }
    }
    return true;
  };

  const occupy = (entry) => {
    const key = `${Math.floor(entry.x / CELL)},${Math.floor(entry.z / CELL)}`;
    let bucket = occupied.get(key);
    if (!bucket) {
      bucket = [];
      occupied.set(key, bucket);
    }
    bucket.push(entry);
  };

  const addTree = (x, z, ground, scale, typeSet, typeIndex, isFar = false) => {
    const arr = isFar ? farInstances[typeIndex] : instances[typeIndex];
    const type = isFar ? farTypes[typeIndex] : nearTypes[typeIndex];
    const rotation = rng.range(0, Math.PI * 2);
    const widthScale = rng.range(.88, 1.3);
    const heightScale = rng.range(.74, 1.28) * (rng.next() > .88 ? rng.range(1.18, 1.34) : 1);
    const tint = new THREE.Color().setHSL(rng.range(.08, .19), rng.range(.08, .22), rng.range(.62, .88));
    const leafTintColor = new THREE.Color().setHSL(rng.range(.11, .23), rng.range(.3, .56), rng.range(.70, 1.0));
    const seat = seatHeight(x, z, scale, isFar);
    const entry = {
      x, z, ground: seat, scale, rotation, widthScale, heightScale, tint, leafTintColor,
      type, isFar,
    };
    arr.push(entry);
    treeData.push(entry);
    occupy(entry);

    if (!isFar && ground < 1.15) {
      rootBosses.push({ x, z, y: seat, scale: scale * widthScale, color: tint });
    }

    // Only trees actually standing in the shallows get a hull collider. Trees
    // up the bank are already fenced off by the terrain, and their oversized
    // cylinders used to feel like invisible walls out in the channel.
    if (ground < .15 && ground > -.9) {
      colliders.push({
        x, z,
        radius: type.rootRadius * scale * widthScale * .58,
        kind: 'root',
      });
    }
  };

  // Interior forest on each island. Bias toward the outer shelf, where
  // Rhizophora stilt roots frame the water.
  for (const island of islands) {
    const area = island.rx * island.rz * Math.PI;
    const target = Math.min(152, Math.max(10, Math.round(area / 24)));
    let placed = 0;
    let attempts = 0;
    while (placed < target && attempts < target * 75) {
      attempts++;
      const a = rng.range(0, Math.PI * 2);
      const rr = Math.pow(rng.next(), island.rx < 8 ? .55 : .72);
      const d = rr * 1.04;
      const localX = Math.cos(a) * d * island.rx;
      const localZ = Math.sin(a) * d * island.rz;
      const ca = Math.cos(island.rot), sa = Math.sin(island.rot);
      const x = island.cx + localX * ca - localZ * sa;
      const z = island.cz + localX * sa + localZ * ca;
      const h = heightAt(x, z);
      if (h < .05 || h > 3.8) continue;
      if (Math.hypot(x, z) > 160) continue;
      const scale = rng.range(4.3, 8.6) * (rng.next() > .9 ? 1.22 : 1);
      if (!fits(x, z, scale)) continue;
      const typeRoll = rng.next();
      let typeIndex = Math.min(4, Math.floor(rng.range(0, 5)));
      if (typeRoll > .94) typeIndex = 5;
      addTree(x, z, h, scale, nearTypes, typeIndex, false);
      placed++;
    }

    // A fringe of trees standing in shallow water. They are spaced by their
    // actual root spread, not a fixed 1.15 m, so stilt roots never interlock.
    const fringeCount = Math.min(64, Math.max(6, Math.round(Math.sqrt(area) * 1.05)));
    let fringePlaced = 0;
    for (let tries = 0; fringePlaced < fringeCount && tries < fringeCount * 90; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(.7, 1.12);
      const localX = Math.cos(a) * d * island.rx;
      const localZ = Math.sin(a) * d * island.rz;
      const ca = Math.cos(island.rot), sa = Math.sin(island.rot);
      const x = island.cx + localX * ca - localZ * sa;
      const z = island.cz + localX * sa + localZ * ca;
      const h = heightAt(x, z);
      if (h < -.62 || h > .48) continue;
      if (Math.hypot(x, z) > 162) continue;
      const scale = rng.range(4.7, 8.0);
      if (!fits(x, z, scale)) continue;
      const typeIndex = rng.next() > .15 ? Math.floor(rng.range(0, 3)) : 3;
      addTree(x, z, h, scale, nearTypes, typeIndex, false);
      fringePlaced++;
    }
  }

  // Dense far shoreline, planted just beyond the navigable water.
  for (let i = 0; i < 2300; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(134, 206);
    const x = Math.cos(a) * r + rng.range(-11, 11);
    const z = Math.sin(a) * r + rng.range(-11, 11);
    const h = heightAt(x, z);
    if (h < -.34 || h > 7.5) continue;
    const scale = rng.range(5.2, 10);
    if (!fits(x, z, scale, true)) continue;
    const ti = rng.next() > .955 ? 2 : Math.floor(rng.range(0, 2));
    addTree(x, z, h, scale, farTypes, ti, true);
  }

  // Build the instanced forest.
  const dummy = new THREE.Object3D();
  const buildBatch = (types, arrays, isFar) => {
    for (let ti = 0; ti < types.length; ti++) {
      const type = types[ti];
      const list = arrays[ti];
      if (!list.length) continue;
      const barkMesh = new THREE.InstancedMesh(type.bark, materials.world.bark, list.length);
      barkMesh.castShadow = !isFar;
      barkMesh.receiveShadow = true;
      barkMesh.name = `Mangrove trunks ${isFar ? 'far' : 'near'} ${ti}`;
      let leafMesh = null;
      if (type.leaves) {
        leafMesh = new THREE.InstancedMesh(type.leaves, isFar ? leafFarMat : leafMat, list.length);
        leafMesh.castShadow = !isFar;
        leafMesh.receiveShadow = true;
        leafMesh.name = `Mangrove canopy ${isFar ? 'far' : 'near'} ${ti}`;
      }
      list.forEach((tree, index) => {
        dummy.position.set(tree.x, tree.ground, tree.z);
        dummy.rotation.set(0, tree.rotation, 0);
        dummy.scale.set(tree.scale * tree.widthScale, tree.scale * tree.heightScale, tree.scale * tree.widthScale);
        dummy.updateMatrix();
        barkMesh.setMatrixAt(index, dummy.matrix);
        barkMesh.setColorAt(index, tree.tint);
        if (leafMesh) {
          leafMesh.setMatrixAt(index, dummy.matrix);
          leafMesh.setColorAt(index, tree.leafTintColor);
        }
      });
      barkMesh.instanceMatrix.needsUpdate = true;
      if (barkMesh.instanceColor) barkMesh.instanceColor.needsUpdate = true;
      group.add(barkMesh);
      if (leafMesh) {
        leafMesh.instanceMatrix.needsUpdate = true;
        if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
        group.add(leafMesh);
      }
    }
  };
  buildBatch(nearTypes, instances, false);
  buildBatch(farTypes, farInstances, true);

  // Low mud-and-root collars seat shoreline trunks into the bank. They hide
  // slope gaps where the splayed prop roots meet uneven ground.
  const bossGeo = new THREE.IcosahedronGeometry(1, 1);
  bossGeo.scale(1, .3, 1);
  const bossMesh = new THREE.InstancedMesh(bossGeo, materials.world.pneumatophore, rootBosses.length);
  rootBosses.forEach((boss, index) => {
    dummy.position.set(boss.x, boss.y + boss.scale * .02, boss.z);
    dummy.rotation.set(rng.range(-.1, .1), rng.range(0, Math.PI * 2), rng.range(-.1, .1));
    dummy.scale.set(boss.scale * .26, boss.scale * .24, boss.scale * .26);
    dummy.updateMatrix();
    bossMesh.setMatrixAt(index, dummy.matrix);
    bossMesh.setColorAt(index, boss.color.clone().multiplyScalar(.32));
  });
  bossMesh.castShadow = false;
  bossMesh.receiveShadow = true;
  bossMesh.name = 'Mangrove root collars';
  bossMesh.instanceMatrix.needsUpdate = true;
  if (bossMesh.instanceColor) bossMesh.instanceColor.needsUpdate = true;
  group.add(bossMesh);

  // Pneumatophores: thousands of little breathing roots at the waterline.
  const pneuPositions = [];
  for (const island of islands) {
    const count = Math.round(Math.sqrt(island.rx * island.rz) * 18);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(.74, 1.09);
      const ca = Math.cos(island.rot), sa = Math.sin(island.rot);
      const localX = Math.cos(a) * d * island.rx;
      const localZ = Math.sin(a) * d * island.rz;
      const x = island.cx + localX * ca - localZ * sa;
      const z = island.cz + localX * sa + localZ * ca;
      const h = heightAt(x, z);
      if (h > .5 || h < -.65) continue;
      pneuPositions.push({ x, z, h, height: rng.range(.12, .52), width: rng.range(.007, .016) });
    }
  }
  const pneuGeo = new THREE.ConeGeometry(1, 1, 4);
  pneuGeo.translate(0, .5, 0);
  const pneuMesh = new THREE.InstancedMesh(pneuGeo, materials.world.pneumatophore, pneuPositions.length);
  pneuPositions.forEach((p, i) => {
    dummy.position.set(p.x, p.h - .06, p.z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), rng.range(-.08, .08));
    dummy.scale.set(p.width, p.height, p.width);
    dummy.updateMatrix();
    pneuMesh.setMatrixAt(i, dummy.matrix);
  });
  pneuMesh.castShadow = false;
  pneuMesh.receiveShadow = true;
  pneuMesh.instanceMatrix.needsUpdate = true;
  group.add(pneuMesh);

  // Ferns and sedges in the understory.
  const fernGeo = createFernGeometry();
  const fernPositions = [];
  for (const island of islands) {
    const count = Math.round(Math.sqrt(island.rx * island.rz) * 12.5);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(.3, 1.0);
      const ca = Math.cos(island.rot), sa = Math.sin(island.rot);
      const localX = Math.cos(a) * d * island.rx;
      const localZ = Math.sin(a) * d * island.rz;
      const x = island.cx + localX * ca - localZ * sa;
      const z = island.cz + localX * sa + localZ * ca;
      const h = heightAt(x, z);
      if (h < .05 || h > 3.4) continue;
      fernPositions.push({ x, z, h: h - .08, scale: rng.range(.5, 1.6), rot: rng.range(0, Math.PI * 2) });
    }
  }
  const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, fernPositions.length);
  fernPositions.forEach((p, i) => {
    dummy.position.set(p.x, p.h - .03, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    fernMesh.setMatrixAt(i, dummy.matrix);
    fernMesh.setColorAt(i, new THREE.Color().setHSL(rng.range(.17, .28), rng.range(.2, .4), rng.range(.55, .9)));
  });
  fernMesh.castShadow = false;
  fernMesh.receiveShadow = true;
  fernMesh.instanceMatrix.needsUpdate = true;
  if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
  group.add(fernMesh);

  // Low mangrove scrub knits the root zone to the canopy so the shoreline
  // reads as a thicket rather than a row of bare poles.
  const shrubGeo = createShrubGeometry();
  const shrubPositions = [];
  for (const island of islands) {
    const area = island.rx * island.rz * Math.PI;
    const count = Math.min(620, Math.max(26, Math.round(Math.sqrt(area) * 11)));
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(.25, 1.1);
      const ca = Math.cos(island.rot), sa = Math.sin(island.rot);
      const localX = Math.cos(a) * d * island.rx;
      const localZ = Math.sin(a) * d * island.rz;
      const x = island.cx + localX * ca - localZ * sa;
      const z = island.cz + localX * sa + localZ * ca;
      const h = heightAt(x, z);
      if (h < -.32 || h > 3.8) continue;
      shrubPositions.push({
        x, z, h: h - .1,
        scale: rng.range(.72, 2.2),
        rot: rng.range(0, Math.PI * 2),
        color: new THREE.Color().setHSL(rng.range(.16, .27), rng.range(.3, .52), rng.range(.55, .82)),
      });
    }
  }
  const shrubMesh = new THREE.InstancedMesh(shrubGeo, leafMat, shrubPositions.length);
  shrubPositions.forEach((p, i) => {
    dummy.position.set(p.x, p.h - .04, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.scale, p.scale * rng.range(.85, 1.3), p.scale);
    dummy.updateMatrix();
    shrubMesh.setMatrixAt(i, dummy.matrix);
    shrubMesh.setColorAt(i, p.color);
  });
  shrubMesh.castShadow = false;
  shrubMesh.receiveShadow = true;
  shrubMesh.name = 'Mangrove understory';
  shrubMesh.instanceMatrix.needsUpdate = true;
  if (shrubMesh.instanceColor) shrubMesh.instanceColor.needsUpdate = true;
  group.add(shrubMesh);

  // Fallen branches and driftwood at the shore.
  const logGeo = new THREE.CylinderGeometry(.09, .14, 1, 7, 1);
  logGeo.rotateZ(Math.PI / 2);
  const logCount = 80;
  const logMesh = new THREE.InstancedMesh(logGeo, materials.world.deadwood, logCount);
  let logsPlaced = 0;
  for (let tries = 0; logsPlaced < logCount && tries < 1200; tries++) {
    const island = islands[Math.floor(rng.range(0, islands.length))];
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(.7, 1.13);
    const ca = Math.cos(island.rot), sa = Math.sin(island.rot);
    const x = island.cx + Math.cos(a) * d * island.rx * ca - Math.sin(a) * d * island.rz * sa;
    const z = island.cz + Math.cos(a) * d * island.rx * sa + Math.sin(a) * d * island.rz * ca;
    const h = heightAt(x, z);
    if (h < -.3 || h > .8) continue;
    const yaw = rng.range(0, Math.PI * 2);
    const length = rng.range(1.2, 4.4);
    const dx = Math.cos(yaw) * length * .4;
    const dz = -Math.sin(yaw) * length * .4;
    const seat = Math.min(h, heightAt(x + dx, z + dz), heightAt(x - dx, z - dz));
    dummy.position.set(x, seat + .07, z);
    dummy.rotation.set(rng.range(-.12, .12), yaw, rng.range(-.1, .1));
    dummy.scale.set(length, rng.range(.5, 1.2), rng.range(.5, 1.2));
    dummy.updateMatrix();
    logMesh.setMatrixAt(logsPlaced++, dummy.matrix);
  }
  logMesh.count = logsPlaced;
  logMesh.castShadow = true;
  logMesh.receiveShadow = true;
  logMesh.instanceMatrix.needsUpdate = true;
  group.add(logMesh);

  // Drifting leaf litter on the water surface.
  const leafSpecks = new THREE.InstancedMesh(new THREE.PlaneGeometry(.18, .07), materials.world.deadwood, 240);
  for (let i = 0; i < 240; i++) {
    const island = islands[Math.floor(rng.range(0, islands.length))];
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(1.05, 1.35);
    const x = island.cx + Math.cos(a) * island.rx * r;
    const z = island.cz + Math.sin(a) * island.rz * r;
    dummy.position.set(x, .035, z);
    dummy.rotation.set(-Math.PI / 2 + rng.range(-.04, .04), 0, rng.range(0, Math.PI * 2));
    dummy.scale.setScalar(rng.range(.55, 1.5));
    dummy.updateMatrix();
    leafSpecks.setMatrixAt(i, dummy.matrix);
  }
  leafSpecks.receiveShadow = true;
  leafSpecks.instanceMatrix.needsUpdate = true;
  group.add(leafSpecks);

  const birds = createBirds(scene);

  return {
    group,
    colliders,
    treeCount: treeData.length,
    nearTreeCount: treeData.filter(t => !t.isFar).length,
    update(time, dt) {
      wind.value = time;
      for (const bird of birds) {
        const t = time * bird.speed + bird.phase;
        const x = bird.centerX + Math.cos(t) * bird.radius;
        const z = bird.centerZ + Math.sin(t) * bird.radius * .68;
        const nextX = bird.centerX + Math.cos(t + .03) * bird.radius;
        const nextZ = bird.centerZ + Math.sin(t + .03) * bird.radius * .68;
        bird.g.position.set(x, bird.height + Math.sin(time * .35 + bird.offset) * 2.2, z);
        bird.g.rotation.y = Math.atan2(nextX - x, nextZ - z);
        const flap = Math.sin(time * bird.flap + bird.offset);
        bird.left.rotation.z = flap * .65;
        bird.right.rotation.z = -flap * .65;
      }
    },
  };
}
