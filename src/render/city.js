/**
 * Meridian Quay in three dimensions.
 *
 * A single exterior scene: ground plane, river, street grid, roughly ninety
 * buildings, sixteen detailed venues, traffic, trams, crowds and event effects.
 * The newsroom interior lives in the same scene but on layer 1, so city cameras
 * and broadcast feeds never see it.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { VENUES, VENUE_BY_ID, NEWSROOM } from '../sim/world.js';
import { Rng } from '../core/rng.js';
import { mergeStatic } from './merge.js';
import { clamp, lerp } from '../core/util.js';
import {
  glowTexture,
  smokeTexture,
  starTexture,
  windowTextureVariants,
  signTexture,
  asphaltTexture,
} from './textures.js';


const Y_AXIS = new THREE.Vector3(0, 1, 0);

function material(color, options = {}) {
  const {
    emissive = 0x000000,
    emissiveIntensity = 0,
    roughness = 0.82,
    metalness = 0.12,
    map = null,
    emissiveMap = null,
    transparent = false,
    opacity = 1,
    side = THREE.FrontSide,
    depthWrite = true,
  } = options;
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    roughness,
    metalness,
    map,
    emissiveMap,
    transparent,
    opacity,
    side,
    depthWrite,
  });
}

class Builder {
  constructor(group) {
    this.group = group;
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.cylinder = new THREE.CylinderGeometry(1, 1, 1, 18);
    this.sphere = new THREE.SphereGeometry(1, 14, 10);
    this.cone = new THREE.ConeGeometry(1, 1, 16);
    this.plane = new THREE.PlaneGeometry(1, 1);
    this.materials = new Map();
  }

  mat(color, options = {}) {
    const key = `${color}:${JSON.stringify(options)}`;
    if (!this.materials.has(key)) this.materials.set(key, material(color, options));
    return this.materials.get(key);
  }

  add(parent, geometry, materialInstance, { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, name = '' } = {}) {
    const mesh = new THREE.Mesh(geometry, materialInstance);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set(rx, ry, rz);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  boxAt(parent, color, { x, y, z, w, h, d, emissive, emissiveIntensity, roughness, metalness, ry = 0, transparent, opacity, map }) {
    return this.add(parent, this.box, this.mat(color, { emissive, emissiveIntensity, roughness, metalness, transparent, opacity, map }), {
      x, y, z, sx: w, sy: h, sz: d, ry,
    });
  }

  cyl(parent, color, { x, y, z, r, h, rTop = null, emissive, emissiveIntensity, roughness, metalness, rx = 0, rz = 0 }) {
    const geo = new THREE.CylinderGeometry(rTop ?? r, r, h, 18);
    return this.add(parent, geo, this.mat(color, { emissive, emissiveIntensity, roughness, metalness }), { x, y, z, rx, rz });
  }

  sprite(parent, texture, { x, y, z, sx, sy, color = 0xffffff, opacity = 1, blending = THREE.AdditiveBlending, depthWrite = false }) {
    const materialInstance = new THREE.SpriteMaterial({
      map: texture,
      color,
      transparent: true,
      opacity,
      blending,
      depthWrite,
    });
    const sprite = new THREE.Sprite(materialInstance);
    sprite.position.set(x, y, z);
    sprite.scale.set(sx, sy, 1);
    parent.add(sprite);
    return sprite;
  }
}

/* -------------------------------------------------------------------------- */
/* ground, sky and river                                                       */
/* -------------------------------------------------------------------------- */

function buildSky(group, rng) {
  const uniforms = {
    topColor: { value: new THREE.Color(0x03060f) },
    horizonColor: { value: new THREE.Color(0x1b2436) },
    glowColor: { value: new THREE.Color(0xff8d5c) },
    dawn: { value: 0 },
    sunDir: { value: new THREE.Vector3(-0.45, 0.1, -0.88).normalize() },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2600, 32, 18),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = normalize(world.xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 glowColor;
        uniform float dawn;
        uniform vec3 sunDir;
        varying vec3 vWorld;
        void main() {
          float h = clamp(vWorld.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 color = mix(horizonColor, topColor, pow(h, 1.4));
          float sun = pow(max(dot(normalize(vWorld), sunDir), 0.0), 6.0);
          float band = pow(1.0 - abs(vWorld.y), 8.0);
          color += glowColor * sun * (0.35 + dawn * 1.4);
          color += glowColor * band * (0.05 + dawn * 0.35);
          gl_FragColor = vec4(color, 1.0);
        }`,
    }),
  );
  sky.frustumCulled = false;
  sky.userData.dynamic = true;
  group.add(sky);

  const starGeo = new THREE.BufferGeometry();
  const positions = [];
  const colors = [];
  for (let i = 0; i < 1100; i += 1) {
    const theta = rng.float(0, Math.PI * 2);
    const y = rng.float(0.06, 1);
    const radius = 2200;
    const r = Math.sqrt(1 - y * y) * radius;
    positions.push(Math.cos(theta) * r, y * radius, Math.sin(theta) * r);
    const warmth = rng.float(0.4, 1);
    colors.push(warmth, warmth * 0.92, warmth * 0.82);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  starGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 5.5,
    map: starTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  const moon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(),
    color: 0xcfe2ff,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  }));
  moon.position.set(-620, 420, -1300);
  moon.scale.set(150, 150, 1);
  group.add(moon);

  return {
    uniforms,
    update(progress) {
      const dawn = clamp(progress * 1.25, 0, 1);
      uniforms.dawn.value = dawn;
      uniforms.topColor.value.setHSL(0.62, 0.55, lerp(0.022, 0.1, dawn));
      uniforms.horizonColor.value.setHSL(0.58, 0.4, lerp(0.09, 0.28, dawn));
      uniforms.glowColor.value.setHSL(0.055, 0.85, lerp(0.34, 0.56, dawn));
      starMat.opacity = clamp(0.9 - dawn * 1.15, 0, 0.9);
      moon.material.opacity = clamp(0.6 - dawn, 0, 0.6);
    },
  };
}

function buildGround(builder, group) {
  const ground = builder.add(
    group,
    new THREE.PlaneGeometry(3200, 3200),
    builder.mat(0x080d12, { roughness: 1, metalness: 0 }),
    { rx: -Math.PI / 2, y: -0.4 },
  );
  ground.name = 'ground';

  const district = builder.add(
    group,
    new THREE.PlaneGeometry(1180, 860),
    builder.mat(0x0c1218, { roughness: 0.96, metalness: 0.04, map: asphaltTexture() }),
    { rx: -Math.PI / 2, y: 0, z: -40 },
  );
  district.name = 'district';
  return district;
}

function buildRiver(builder, group) {
  const uniforms = {
    time: { value: 0 },
    deep: { value: new THREE.Color(0x06121d) },
    shallow: { value: new THREE.Color(0x133348) },
    sky: { value: new THREE.Color(0x2a3b52) },
    dawn: { value: 0 },
  };
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(2200, 92, 40, 6),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float time;
        uniform vec3 deep;
        uniform vec3 shallow;
        uniform vec3 sky;
        uniform float dawn;
        varying vec2 vUv;
        varying vec3 vWorld;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float ripple = sin(vWorld.x * 0.25 + time * 1.4) * 0.5
                       + sin(vWorld.x * 0.11 - time * 0.9 + vWorld.z * 0.2) * 0.5
                       + sin(vWorld.z * 0.6 + time * 2.1) * 0.25;
          float sparkle = smoothstep(0.86, 1.0, ripple * 0.5 + 0.5 + hash(floor(vWorld.xz * 0.6)) * 0.18);
          vec3 color = mix(deep, shallow, clamp(vUv.y, 0.0, 1.0) * 0.6 + 0.2);
          color += sky * (0.16 + dawn * 0.22);
          color += vec3(1.0, 0.78, 0.5) * sparkle * (0.05 + dawn * 0.18);
          float bank = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
          gl_FragColor = vec4(color * (0.5 + bank * 0.5), 1.0);
        }`,
    }),
  );
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, -0.6, 360);
  river.name = 'river';
  river.userData.dynamic = true;
  group.add(river);

  // Embankments
  builder.boxAt(group, 0x161d24, { x: 0, y: 0.6, z: 311, w: 1180, h: 2.2, d: 8 });
  builder.boxAt(group, 0x161d24, { x: 0, y: 0.6, z: 408, w: 1180, h: 2.2, d: 8 });
  for (let x = -560; x <= 560; x += 36) {
    builder.boxAt(group, 0x222b33, { x, y: 1.2, z: 309, w: 2, h: 2.4, d: 6 });
  }
  return {
    update(time, progress) {
      uniforms.time.value = time;
      uniforms.dawn.value = progress;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* streets, buildings and traffic                                              */
/* -------------------------------------------------------------------------- */

function buildStreets(builder, group) {
  const roadMat = builder.mat(0x11171d, { roughness: 0.95, metalness: 0.05, map: asphaltTexture() });
  const dashGeo = new THREE.BoxGeometry(4, 0.06, 0.4);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0x6a5b3c });
  const dashes = [];
  const zRoads = [-390, -330, -270, -210, -150, -90, -30, 30, 90, 150, 210, 270];
  const xRoads = [-470, -390, -310, -230, -150, -70, 10, 90, 170, 250, 330, 410, 490];

  for (const z of zRoads) {
    builder.add(group, new THREE.PlaneGeometry(1180, 12), roadMat, { rx: -Math.PI / 2, y: 0.03, z });
    for (let x = -580; x < 580; x += 16) dashes.push({ x, z, axis: 'x' });
  }
  for (const x of xRoads) {
    builder.add(group, new THREE.PlaneGeometry(12, 730), roadMat, { rx: -Math.PI / 2, y: 0.035, z: -30 });
    for (let z = -390; z < 300; z += 16) dashes.push({ x, z, axis: 'z' });
  }
  const instanced = new THREE.InstancedMesh(dashGeo, dashMat, dashes.length);
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  dashes.forEach((dash, index) => {
    rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), dash.axis === 'x' ? 0 : Math.PI / 2);
    matrix.compose(new THREE.Vector3(dash.x, 0.08, dash.z), rotation, scale);
    instanced.setMatrixAt(index, matrix);
  });
  instanced.frustumCulled = false;
  group.add(instanced);

  // Street lamps along the main avenues, drawn as a single point cloud.
  const lampPositions = [];
  for (const z of zRoads) {
    for (let x = -540; x <= 540; x += 44) lampPositions.push(x, 7.5, z + 5.5);
  }
  for (const x of xRoads) {
    for (let z = -360; z <= 280; z += 52) lampPositions.push(x + 5.5, 7.5, z);
  }
  const lampGeo = new THREE.BufferGeometry();
  lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lampPositions, 3));
  const lamps = new THREE.Points(
    lampGeo,
    new THREE.PointsMaterial({
      color: 0xffc98a,
      size: 9,
      map: glowTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  group.add(lamps);
  return lamps;
}

function buildBuildings(builder, group, rng) {
  const windowTextures = windowTextureVariants();
  const buildings = [];
  const blockXs = [];
  for (let x = -470; x <= 490; x += 80) blockXs.push(x + 38);
  const blockZs = [];
  for (let z = -390; z <= 300; z += 60) blockZs.push(z + 28);

  const tint = [0x2a3340, 0x243039, 0x343b45, 0x1e2a33, 0x2f3a44];
  const buildingMaterials = new Map();
  let count = 0;

  for (const cz of blockZs) {
    for (const cx of blockXs) {
      if (Math.abs(cz - 360) < 62) continue;
      const nearVenue = VENUES.some((venue) => Math.hypot(venue.x - cx, venue.z - cz) < venue.radius + 26);
      if (nearVenue) continue;
      const cluster = rng.int(1, 2);
      for (let c = 0; c < cluster; c += 1) {
        const ox = rng.float(-16, 16) + (c === 1 ? rng.pick([-20, 20]) : 0);
        const oz = rng.float(-13, 13);
        const w = rng.float(16, 30);
        const d = rng.float(14, 26);
        const downtown = Math.hypot(cx + 40, cz + 60) < 300;
        let h = downtown ? rng.float(28, 92) : rng.float(12, 42);
        if (rng.chance(0.08)) h *= 1.7;
        h = Math.min(h, 138);
        // Share the five window textures and bake the tiling into the UVs, so
        // ninety buildings collapse into a couple of dozen material batches.
        const textureIndex = rng.int(0, windowTextures.length - 1);
        const texture = windowTextures[textureIndex];
        const repeatX = Math.max(1, w / 12);
        const repeatY = Math.max(1, h / 14);
        const geometry = builder.box.clone();
        const uv = geometry.attributes.uv;
        for (let i = 0; i < uv.count; i += 1) {
          uv.setXY(i, uv.getX(i) * repeatX, uv.getY(i) * repeatY);
        }
        const colour = rng.pick(tint);
        const materialKey = `${textureIndex}:${colour}`;
        let materialInstance = buildingMaterials.get(materialKey);
        if (!materialInstance) {
          materialInstance = new THREE.MeshStandardMaterial({
            color: colour,
            map: texture,
            emissiveMap: texture,
            emissive: 0xffffff,
            emissiveIntensity: 0.6,
            roughness: 0.66,
            metalness: 0.24,
          });
          buildingMaterials.set(materialKey, materialInstance);
        }
        const mesh = builder.add(group, geometry, materialInstance, {
          x: cx + ox,
          y: h / 2,
          z: cz + oz,
          sx: w,
          sy: h,
          sz: d,
        });
        mesh.name = `building-${count}`;
        buildings.push(mesh);

        // podium / roof
        builder.boxAt(group, 0x0f151b, { x: cx + ox, y: 2.4, z: cz + oz, w: w * 1.14, h: 4.8, d: d * 1.14 });
        builder.boxAt(group, 0x141b21, { x: cx + ox, y: h + 0.5, z: cz + oz, w: w * 1.02, h: 1, d: d * 1.02 });
        if (h > 48) {
          builder.cyl(group, 0x2a333c, { x: cx + ox, y: h + 8, z: cz + oz, r: 0.35, h: 16, rTop: 0.1 });
          const beacon = new THREE.Sprite(new THREE.SpriteMaterial({
            map: glowTexture(),
            color: 0xff5555,
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }));
          beacon.position.set(cx + ox, h + 16, cz + oz);
          beacon.scale.set(7, 7, 1);
          group.add(beacon);
        } else if (rng.chance(0.5)) {
          builder.boxAt(group, 0x1c242b, { x: cx + ox + rng.float(-4, 4), y: h + 2, z: cz + oz + rng.float(-4, 4), w: 6, h: 3, d: 5 });
        }
        count += 1;
      }
    }
  }
  return buildings;
}

function buildTraffic(group, rng) {
  const count = 74;
  const bodies = new THREE.InstancedMesh(
    new THREE.BoxGeometry(3.4, 1.5, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.6, metalness: 0.4 }),
    count,
  );
  bodies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const palette = [0xd9d4c5, 0x3c4a58, 0x8d3b32, 0x22455a, 0xc28b3c, 0x2a2f36, 0x6b7f83];
  const cars = [];
  const lanesZ = [-386, -326, -266, -206, -146, -86, -26, 34, 94, 154, 214, 274];
  const lanesX = [-466, -386, -306, -226, -146, -66, 14, 94, 174, 254, 334, 414, 494];
  for (let i = 0; i < count; i += 1) {
    const axis = rng.chance(0.6) ? 'x' : 'z';
    const lane = axis === 'x' ? rng.pick(lanesZ) : rng.pick(lanesX);
    cars.push({
      axis,
      lane: lane + rng.pick([-2.6, 2.6]),
      offset: rng.float(0, 1200),
      speed: rng.float(9, 22),
      dir: rng.chance(0.5) ? 1 : -1,
      x: 0,
      z: 0,
    });
    const color = new THREE.Color(rng.pick(palette));
    bodies.setColorAt(i, color);
  }
  bodies.frustumCulled = false;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  group.add(bodies);

  // Bridge traffic: cars crossing the river on the deck.
  const bridgeCars = [];
  const bridgeBodies = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.8, 1.4, 3.6),
    new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.6, metalness: 0.4 }),
    10,
  );
  for (let i = 0; i < 10; i += 1) {
    bridgeCars.push({
      offset: rng.float(0, 120),
      speed: rng.float(7, 14),
      lane: rng.chance(0.5) ? 325 : 336,
      dir: rng.chance(0.5) ? 1 : -1,
    });
    bridgeBodies.setColorAt(i, new THREE.Color(rng.pick(palette)));
  }
  bridgeBodies.frustumCulled = false;
  if (bridgeBodies.instanceColor) bridgeBodies.instanceColor.needsUpdate = true;
  group.add(bridgeBodies);

  const headlights = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 2 * 3), 3)),
    new THREE.PointsMaterial({
      color: 0xfff2cc,
      size: 5,
      map: glowTexture(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const taillights = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 2 * 3), 3)),
    new THREE.PointsMaterial({
      color: 0xff3b30,
      size: 4,
      map: glowTexture(),
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  headlights.frustumCulled = false;
  taillights.frustumCulled = false;
  group.add(headlights, taillights);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const tempPosition = new THREE.Vector3();
  const headPos = headlights.geometry.attributes.position;
  const tailPos = taillights.geometry.attributes.position;

  return {
    update(dt, time, holdFactor = 1) {
      cars.forEach((car, index) => {
        car.offset = (car.offset + car.speed * dt * car.dir * holdFactor + 1200) % 1200;
        let x;
        let z;
        if (car.axis === 'x') {
          x = -600 + car.offset;
          z = car.lane;
        } else {
          x = car.lane;
          z = -400 + (car.offset / 1200) * 700;
        }
        car.x = x;
        car.z = z;
        const angle = car.axis === 'x' ? (car.dir > 0 ? 0 : Math.PI) : (car.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
        quaternion.setFromAxisAngle(Y_AXIS, angle);
        matrix.compose(tempPosition.set(x, 1.1, z), quaternion, scale);
        bodies.setMatrixAt(index, matrix);
        const forward = car.axis === 'x' ? car.dir * 2.1 : 0;
        const forwardZ = car.axis === 'z' ? car.dir * 2.1 : 0;
        headPos.setXYZ(index * 2, x + forward, 1.2, z + forwardZ);
        headPos.setXYZ(index * 2 + 1, x + forward, 1.2, z + forwardZ);
        tailPos.setXYZ(index * 2, x - forward, 1.1, z - forwardZ);
        tailPos.setXYZ(index * 2 + 1, x - forward, 1.1, z - forwardZ);
      });
      bodies.instanceMatrix.needsUpdate = true;
      headPos.needsUpdate = true;
      tailPos.needsUpdate = true;

      bridgeCars.forEach((car, index) => {
        car.offset = (car.offset + car.speed * dt * car.dir + 120) % 120;
        const z = 320 + car.offset;
        quaternion.setFromAxisAngle(Y_AXIS, car.dir > 0 ? Math.PI : 0);
        matrix.compose(tempPosition.set(car.lane, 10.4, z), quaternion, scale);
        bridgeBodies.setMatrixAt(index, matrix);
      });
      bridgeBodies.instanceMatrix.needsUpdate = true;
    },
  };
}

function buildTrams(group, rng) {
  const points = [
    new THREE.Vector3(-150, 7.4, -330),
    new THREE.Vector3(-170, 7.4, -170),
    new THREE.Vector3(-40, 7.4, -30),
    new THREE.Vector3(90, 7.4, 20),
    new THREE.Vector3(200, 7.4, -20),
    new THREE.Vector3(270, 7.4, 120),
    new THREE.Vector3(300, 7.4, 300),
  ];
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.2);
  const railGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(200));
  const rail = new THREE.Line(railGeo, new THREE.LineBasicMaterial({ color: 0x3a4a56, transparent: true, opacity: 0.7 }));
  group.add(rail);

  const pylons = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.8, 7.4, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x1b232a }),
    44,
  );
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 44; i += 1) {
    const p = curve.getPointAt(i / 43);
    matrix.makeTranslation(p.x, 3.7, p.z);
    pylons.setMatrixAt(i, matrix);
  }
  pylons.frustumCulled = false;
  group.add(pylons);

  const trams = [];
  for (let i = 0; i < 4; i += 1) {
    const tram = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 3.1, 15),
      new THREE.MeshStandardMaterial({ color: 0x28444f, roughness: 0.5, metalness: 0.4 }),
    );
    body.position.y = 0;
    tram.add(body);
    const windows = new THREE.Mesh(
      new THREE.BoxGeometry(3.34, 1.2, 12.4),
      new THREE.MeshStandardMaterial({ color: 0xffe0a8, emissive: 0xffc477, emissiveIntensity: 0.85 }),
    );
    windows.position.y = 0.5;
    tram.add(windows);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xffc070,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    glow.scale.set(9, 9, 1);
    glow.position.y = 1.4;
    tram.add(glow);
    tram.userData.dynamic = true;
    group.add(tram);
    trams.push({ object: tram, t: i / 4, speed: rng.float(0.008, 0.014) });
  }

  return {
    update(dt, hold = 1) {
      trams.forEach((tram) => {
        tram.t = (tram.t + tram.speed * dt * hold) % 1;
        const point = curve.getPointAt(tram.t);
        const ahead = curve.getPointAt((tram.t + 0.004) % 1);
        tram.object.position.copy(point);
        tram.object.lookAt(ahead.x, point.y, ahead.z);
      });
    },
    curve,
  };
}

function buildFerry(group) {
  const ferry = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(26, 3, 9),
    new THREE.MeshStandardMaterial({ color: 0x1d3540, roughness: 0.7, metalness: 0.3 }),
  );
  hull.position.y = 1.2;
  ferry.add(hull);
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(18, 4, 7),
    new THREE.MeshStandardMaterial({ color: 0x2c4b55, roughness: 0.6, metalness: 0.2 }),
  );
  cabin.position.y = 4.4;
  ferry.add(cabin);
  const windows = new THREE.Mesh(
    new THREE.BoxGeometry(16, 1.2, 7.2),
    new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc070, emissiveIntensity: 0.9 }),
  );
  windows.position.y = 4.8;
  ferry.add(windows);
  ferry.userData.dynamic = true;
  group.add(ferry);
  let offset = 0;
  return {
    update(dt, hold = 1) {
      offset = (offset + dt * 4 * hold) % 1400;
      ferry.position.set(-700 + offset, -0.2, 356);
      ferry.rotation.y = Math.PI / 2;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* venue architecture                                                          */
/* -------------------------------------------------------------------------- */

function addVenueSign(builder, group, venue, y, zOffset = 0) {
  const texture = signTexture([venue.short.replace(' · ', ' ')], {
    width: 640,
    height: 128,
    fg: venue.accent,
    border: venue.accent,
    bg: '#070b0e',
  });
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 6.8),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }),
  );
  sign.position.set(venue.x, y, venue.z + venue.radius * 0.75 + zOffset);
  sign.rotation.y = Math.PI;
  group.add(sign);
  return sign;
}

function buildVenue(builder, group, venue, rng, fx) {
  const venueGroup = new THREE.Group();
  venueGroup.position.set(venue.x, 0, venue.z);
  venueGroup.name = `venue-${venue.id}`;
  group.add(venueGroup);
  const accent = new THREE.Color(venue.accent);
  const lights = [];

  const kind = venue.kind;
  if (kind === 'arena') {
    const bowl = builder.add(venueGroup, new THREE.CylinderGeometry(58, 64, 16, 40, 1, true), builder.mat(0x1b242c, { roughness: 0.85 }), { y: 8 });
    bowl.material.side = THREE.DoubleSide;
    builder.add(venueGroup, new THREE.CylinderGeometry(59, 59, 1.4, 40), builder.mat(0x24313a, { emissive: accent, emissiveIntensity: 0.25 }), { y: 17 });
    builder.add(venueGroup, new THREE.PlaneGeometry(76, 44), builder.mat(0x12332a, { roughness: 0.9, emissive: 0x0d2b22, emissiveIntensity: 0.5 }), { rx: -Math.PI / 2, y: 1.8 });
    // goal frames
    for (const dz of [-18, 18]) {
      builder.boxAt(venueGroup, 0xdfe6e0, { x: 0, y: 3.4, z: dz, w: 0.5, h: 0.5, d: 8 });
    }
    const mastMat = builder.mat(0x2a333c);
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const x = Math.cos(angle) * 66;
      const z = Math.sin(angle) * 66;
      builder.add(venueGroup, new THREE.CylinderGeometry(1.1, 1.6, 40, 8), mastMat, { x, y: 20, z });
      const lampArray = builder.boxAt(venueGroup, 0x303a44, { x, y: 41, z, w: 12, h: 4, d: 3 });
      const lens = builder.boxAt(venueGroup, 0xfff6d8, {
        x, y: 41, z: z + 1.6, w: 11, h: 3, d: 0.4, emissive: 0xffe8b0, emissiveIntensity: 1.4,
      });
      lights.push(lens);
      lampArray.userData.lamp = true;
    }
    builder.boxAt(venueGroup, 0x0b1014, { x: 0, y: 30, z: 0, w: 18, h: 9, d: 2 });
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(17, 8),
      new THREE.MeshBasicMaterial({ color: 0x1d4f3c }),
    );
    screen.position.set(0, 30, 1.02);
    venueGroup.add(screen);
    fx.arenaScreen = screen;
    builder.cyl(venueGroup, 0x2a333c, { x: 0, y: 22, z: 0, r: 0.5, h: 6 });
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.72 }, 14, 0);
  } else if (kind === 'plaza') {
    builder.add(venueGroup, new THREE.CylinderGeometry(60, 60, 0.6, 40), builder.mat(0x1a2228, { roughness: 0.95 }), { y: 0.3 });
    builder.add(venueGroup, new THREE.CylinderGeometry(58, 58, 0.3, 40), builder.mat(0x212a31, { roughness: 0.9 }), { y: 0.65 });
    // fountain
    builder.add(venueGroup, new THREE.CylinderGeometry(13, 13.5, 2.2, 28), builder.mat(0x252f36), { y: 1.1 });
    const water = builder.add(venueGroup, new THREE.CylinderGeometry(11.4, 11.4, 0.3, 28), builder.mat(0x1d6672, { emissive: 0x2c9aa6, emissiveIntensity: 0.5, roughness: 0.2, metalness: 0.4 }), { y: 2.25 });
    fx.fountainWater = water;
    builder.cyl(venueGroup, 0x2b353d, { x: 0, y: 4, z: 0, r: 1, h: 4 });
    builder.add(venueGroup, new THREE.ConeGeometry(4, 7, 14), builder.mat(0x303b44), { y: 9 });
    // obelisk
    builder.boxAt(venueGroup, 0x27313a, { x: 24, y: 12, z: -16, w: 3.4, h: 24, d: 3.4 });
    builder.add(venueGroup, new THREE.ConeGeometry(2.4, 5, 4), builder.mat(0x27313a), { x: 24, y: 26, z: -16, ry: Math.PI / 4 });
    // stage
    builder.boxAt(venueGroup, 0x1c242b, { x: -8, y: 1.4, z: 34, w: 26, h: 2.8, d: 12 });
    builder.boxAt(venueGroup, 0x11181d, { x: -8, y: 8, z: 40, w: 28, h: 0.8, d: 0.8 });
    for (const x of [-20, 4]) {
      builder.boxAt(venueGroup, 0x11181d, { x, y: 4, z: 40, w: 0.6, h: 8, d: 0.6 });
    }
    for (let i = 0; i < 10; i += 1) {
      const angle = (i / 10) * Math.PI * 2;
      const x = Math.cos(angle) * 42;
      const z = Math.sin(angle) * 42;
      builder.cyl(venueGroup, 0x2a343c, { x, y: 3.4, z, r: 0.3, h: 6.8 });
      builder.cyl(venueGroup, 0xffddae, { x, y: 7, z, r: 0.5, h: 0.8, emissive: 0xffcc88, emissiveIntensity: 1.2 });
    }
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.8 }, 8);
  } else if (kind === 'station') {
    builder.boxAt(venueGroup, 0x1c2630, { x: 0, y: 8, z: 0, w: 74, h: 16, d: 34 });
    builder.boxAt(venueGroup, 0x111a22, { x: 0, y: 17.5, z: 0, w: 86, h: 1.4, d: 42 });
    builder.boxAt(venueGroup, 0x2a3540, { x: 0, y: 12, z: 18, w: 76, h: 8, d: 2 });
    // platforms and trains
    for (const dz of [-15, 15]) {
      builder.boxAt(venueGroup, 0x252f37, { x: 0, y: 1.6, z: dz, w: 82, h: 1, d: 8 });
      const train = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(64, 4.4, 3.8), builder.mat(0x2c4a56, { metalness: 0.5, roughness: 0.4 }));
      body.position.y = 4.4;
      train.add(body);
      const windows = new THREE.Mesh(new THREE.BoxGeometry(60, 1.3, 3.9), new THREE.MeshStandardMaterial({ color: 0xffe9bd, emissive: 0xffcc7a, emissiveIntensity: 1 }));
      windows.position.y = 5.1;
      train.add(windows);
      train.position.set(0, 0, dz);
      venueGroup.add(train);
    }
    for (const dz of [-22, 22]) {
      builder.boxAt(venueGroup, 0x39444e, { x: 0, y: 0.9, z: dz, w: 84, h: 0.4, d: 0.6 });
      builder.boxAt(venueGroup, 0x39444e, { x: 0, y: 0.9, z: dz + 2.6, w: 84, h: 0.4, d: 0.6 });
    }
    for (let i = 0; i < 8; i += 1) {
      builder.cyl(venueGroup, 0x33404a, { x: -36 + i * 10, y: 9.5, z: 20, r: 0.35, h: 4 });
      builder.cyl(venueGroup, 0xffe2ae, { x: -36 + i * 10, y: 11.8, z: 20, r: 0.6, h: 1, emissive: 0xffd08a, emissiveIntensity: 1.1 });
    }
    builder.boxAt(venueGroup, 0x111820, { x: -46, y: 24, z: 0, w: 10, h: 20, d: 10 });
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.8 }, 11);
  } else if (kind === 'market') {
    builder.boxAt(venueGroup, 0x1a2228, { x: 0, y: 1, z: 0, w: 90, h: 2, d: 64 });
    builder.boxAt(venueGroup, 0x223039, { x: 0, y: 6.5, z: 0, w: 52, h: 11, d: 26 });
    builder.boxAt(venueGroup, 0x2c3a44, { x: 0, y: 12.6, z: 0, w: 58, h: 1.6, d: 32 });
    const awnings = [0xd97a4a, 0xcfb25a, 0x4f8a7a, 0xb4555a, 0x5a6fa0];
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const x = -30 + col * 20;
        const z = -30 + row * 22;
        builder.boxAt(venueGroup, 0x2a3238, { x, y: 1.2, z, w: 12, h: 2.4, d: 8 });
        builder.boxAt(venueGroup, rng.pick(awnings), { x, y: 3.2, z, w: 14, h: 0.4, d: 10 });
        if (row !== 1) {
          builder.cyl(venueGroup, 0x3b444a, { x: x + 5, y: 4.4, z: z + 3, r: 0.15, h: 4.5 });
          builder.cyl(venueGroup, 0xffdda2, { x: x + 5, y: 6.8, z: z + 3, r: 0.4, h: 0.7, emissive: 0xffcc88, emissiveIntensity: 1.4 });
        }
      }
    }
    for (let i = 0; i < 30; i += 1) {
      builder.boxAt(venueGroup, 0x3a3f42, { x: rng.float(-42, 42), y: 1.2, z: rng.float(-28, 28), w: rng.float(1, 2.4), h: 1.4, d: 1.4 });
    }
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.78 }, 9);
  } else if (kind === 'tower') {
    const levels = [
      { w: 38, h: 44, y: 22, d: 34 },
      { w: 32, h: 42, y: 65, d: 28 },
      { w: 26, h: 38, y: 105, d: 23 },
      { w: 19, h: 30, y: 139, d: 18 },
    ];
    for (const level of levels) {
      const texture = windowTextureVariants()[1].clone();
      texture.needsUpdate = true;
      texture.repeat.set(level.w / 12, level.h / 14);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x22303d,
        map: texture,
        emissiveMap: texture,
        emissive: 0xffffff,
        emissiveIntensity: 0.7,
        roughness: 0.45,
        metalness: 0.45,
      });
      builder.add(venueGroup, builder.box, mat, { x: 0, y: level.y, z: 0, sx: level.w, sy: level.h, sz: level.d });
    }
    builder.cyl(venueGroup, 0x3b4650, { x: 0, y: 164, z: 0, r: 0.6, h: 22, rTop: 0.2 });
    const crown = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0x9fc4ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    crown.position.set(0, 168, 0);
    crown.scale.set(16, 16, 1);
    venueGroup.add(crown);
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.85 }, 12);
  } else if (kind === 'hospital') {
    builder.boxAt(venueGroup, 0x263039, { x: 0, y: 11, z: 0, w: 54, h: 22, d: 32 });
    builder.boxAt(venueGroup, 0x222b33, { x: 26, y: 7, z: 18, w: 22, h: 14, d: 22 });
    const crossMat = builder.mat(0xff5d5d, { emissive: 0xff3d3d, emissiveIntensity: 1.6 });
    builder.add(venueGroup, new THREE.PlaneGeometry(9, 3), crossMat, { x: 0, y: 19, z: 16.1 });
    builder.add(venueGroup, new THREE.PlaneGeometry(3, 9), crossMat, { x: 0, y: 19, z: 16.1 });
    builder.boxAt(venueGroup, 0x1a232a, { x: -20, y: 3.2, z: 26, w: 20, h: 0.8, d: 12 });
    builder.add(venueGroup, new THREE.CylinderGeometry(8, 8, 0.4, 20), builder.mat(0x2b3640), { x: 24, y: 23, z: -4 });
    for (let i = 0; i < 4; i += 1) {
      builder.cyl(venueGroup, 0xffe2b0, { x: 26 + i * 4, y: 6.4, z: 30, r: 0.3, h: 0.6, emissive: 0xffc070, emissiveIntensity: 1 });
    }
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.8 }, 12);
  } else if (kind === 'promenade') {
    builder.boxAt(venueGroup, 0x1b242b, { x: 0, y: 0.4, z: 0, w: 170, h: 0.8, d: 18 });
    for (let i = 0; i < 16; i += 1) {
      const x = -80 + i * 10.6;
      builder.cyl(venueGroup, 0x2b353c, { x, y: 2.4, z: -6, r: 0.18, h: 4.4 });
      builder.cyl(venueGroup, 0xffd9a4, { x, y: 4.9, z: -6, r: 0.45, h: 0.6, emissive: 0xffc478, emissiveIntensity: 1.5 });
      builder.boxAt(venueGroup, 0x2a333a, { x, y: 0.9, z: 2, w: 3, h: 0.4, d: 1 });
    }
    builder.boxAt(venueGroup, 0x333d45, { x: 0, y: 1.4, z: -10, w: 170, h: 0.12, d: 0.12 });
    for (let i = 0; i < 9; i += 1) {
      const x = -78 + i * 19.5;
      builder.cyl(venueGroup, 0x2b2b26, { x, y: 3, z: 6, r: 0.4, h: 6 });
      builder.add(venueGroup, new THREE.SphereGeometry(4, 10, 8), builder.mat(0x17352c, { roughness: 0.95 }), { x, y: 8, z: 6, sy: 0.8 });
    }
    // bandstand
    builder.add(venueGroup, new THREE.CylinderGeometry(10, 10, 1.2, 20), builder.mat(0x2a3238), { x: 52, y: 1.4, z: 4 });
    builder.add(venueGroup, new THREE.ConeGeometry(12, 5, 20), builder.mat(0x33414a), { x: 52, y: 6.5, z: 4 });
  } else if (kind === 'bridge') {
    builder.boxAt(venueGroup, 0x1e262d, { x: 0, y: 8.4, z: 0, w: 24, h: 1.6, d: 112 });
    builder.boxAt(venueGroup, 0x141b21, { x: 0, y: 7.2, z: 0, w: 20, h: 1, d: 108 });
    for (const dz of [-34, 34]) {
      builder.boxAt(venueGroup, 0x2b333b, { x: -12, y: 24, z: dz, w: 3.4, h: 44, d: 3.4 });
      builder.boxAt(venueGroup, 0x2b333b, { x: 12, y: 24, z: dz, w: 3.4, h: 44, d: 3.4 });
      builder.boxAt(venueGroup, 0x343d46, { x: 0, y: 40, z: dz, w: 27, h: 2.2, d: 2.6 });
    }
    const cableMat = new THREE.LineBasicMaterial({ color: 0x55636e, transparent: true, opacity: 0.85 });
    for (const side of [-12, 12]) {
      for (const dz of [-34, 34]) {
        for (const targetZ of [-8, 8]) {
          const points = [
            new THREE.Vector3(side, 40, dz),
            new THREE.Vector3(side, 22, dz + (targetZ - dz) * 0.5),
            new THREE.Vector3(side, 9.4, targetZ),
          ];
          const curve = new THREE.CatmullRomCurve3(points);
          const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(18)), cableMat);
          venueGroup.add(line);
        }
      }
    }
    for (let i = 0; i < 10; i += 1) {
      const z = -50 + i * 11;
      for (const x of [-11, 11]) {
        builder.boxAt(venueGroup, 0xffd9a0, { x, y: 10.2, z, w: 0.3, h: 0.4, d: 0.3, emissive: 0xffc070, emissiveIntensity: 1.2 });
      }
    }
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.78, y: 0 }, 15);
  } else if (kind === 'depot') {
    for (let i = 0; i < 3; i += 1) {
      builder.boxAt(venueGroup, 0x1e262d, { x: -34 + i * 34, y: 6, z: 0, w: 30, h: 12, d: 48 });
      builder.add(venueGroup, new THREE.CylinderGeometry(15, 15, 30, 16, 1, false, 0, Math.PI), builder.mat(0x2a353d), {
        x: -34 + i * 34, y: 12, z: 0, rz: Math.PI / 2, ry: Math.PI / 2,
      });
    }
    for (let i = 0; i < 8; i += 1) {
      builder.boxAt(venueGroup, 0x33404a, { x: -20 + i * 7, y: 0.8, z: 26, w: 5.6, h: 1.6, d: 0.5 });
      builder.boxAt(venueGroup, 0x2a323a, { x: -20 + i * 7, y: 0.8, z: 30, w: 5.6, h: 1.6, d: 0.5 });
    }
    for (let i = 0; i < 4; i += 1) {
      builder.boxAt(venueGroup, 0x2b3a44, { x: -18 + i * 12, y: 3, z: 36, w: 4, h: 3.4, d: 10 });
      builder.boxAt(venueGroup, 0x1a232a, { x: -18 + i * 12, y: 5.2, z: 36, w: 3.6, h: 1, d: 9 });
    }
    for (const x of [-46, 46]) {
      builder.cyl(venueGroup, 0x2d363e, { x, y: 14, z: -30, r: 0.7, h: 28 });
      builder.boxAt(venueGroup, 0xffe6b8, { x, y: 28, z: -30, w: 7, h: 2, d: 4, emissive: 0xffd79a, emissiveIntensity: 1.2 });
    }
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.8 }, 9);
  } else if (kind === 'culture') {
    builder.boxAt(venueGroup, 0x262c3a, { x: 0, y: 9, z: 0, w: 52, h: 18, d: 30 });
    builder.boxAt(venueGroup, 0x30394a, { x: 0, y: 19, z: 0, w: 40, h: 5, d: 24 });
    builder.boxAt(venueGroup, 0x3a4456, { x: 0, y: 23, z: 0, w: 26, h: 4, d: 16 });
    builder.boxAt(venueGroup, 0x0d1117, { x: 0, y: 3.4, z: 16, w: 20, h: 6, d: 3 });
    for (let i = 0; i < 18; i += 1) {
      const x = -9 + (i % 9) * 2.2;
      const y = i < 9 ? 6.6 : 1.6;
      builder.add(venueGroup, new THREE.SphereGeometry(0.22, 6, 5), builder.mat(0xffe6b0, { emissive: 0xffd28a, emissiveIntensity: 1.8 }), { x, y, z: 17.7 });
    }
    builder.cyl(venueGroup, 0x3a4450, { x: -18, y: 30, z: -6, r: 0.4, h: 20 });
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.8 }, 10);
  } else if (kind === 'industry') {
    builder.boxAt(venueGroup, 0x1c2329, { x: -14, y: 6, z: 0, w: 42, h: 12, d: 34 });
    builder.boxAt(venueGroup, 0x232b32, { x: 28, y: 5, z: -8, w: 26, h: 10, d: 24 });
    for (const x of [-28, 6]) {
      builder.cyl(venueGroup, 0x2c3238, { x, y: 22, z: -18, r: 2.6, h: 44, rTop: 2 });
      builder.cyl(venueGroup, 0x14191e, { x, y: 44.4, z: -18, r: 2.8, h: 1.2 });
    }
    for (const x of [-40, 26]) {
      builder.boxAt(venueGroup, 0x3a4750, { x: x - 8, y: 16, z: 12, w: 1.4, h: 32, d: 1.4 });
      builder.boxAt(venueGroup, 0x3a4750, { x: x + 8, y: 16, z: 12, w: 1.4, h: 32, d: 1.4 });
      builder.boxAt(venueGroup, 0x3a4750, { x, y: 32, z: 12, w: 18, h: 1.4, d: 1.6 });
      builder.boxAt(venueGroup, 0x2d3942, { x, y: 30, z: 12, w: 0.8, h: 4, d: 0.8 });
    }
    for (let i = 0; i < 5; i += 1) {
      builder.add(venueGroup, new THREE.ConeGeometry(rng.float(5, 9), rng.float(4, 8), 7), builder.mat(0x241f1b, { roughness: 1 }), {
        x: rng.float(-36, 24), y: 2, z: rng.float(6, 28),
      });
    }
    for (let i = 0; i < 6; i += 1) {
      builder.cyl(venueGroup, 0xffd9a0, { x: -30 + i * 10, y: 12, z: 20, r: 0.3, h: 0.5, emissive: 0xffc070, emissiveIntensity: 1.4 });
    }
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.8 }, 10);
  } else if (kind === 'school') {
    builder.boxAt(venueGroup, 0x232c31, { x: 0, y: 7, z: 0, w: 48, h: 14, d: 26 });
    builder.boxAt(venueGroup, 0x2b353c, { x: 6, y: 15, z: 0, w: 30, h: 3, d: 18 });
    for (let i = 0; i < 7; i += 1) {
      builder.boxAt(venueGroup, 0xffe3ae, { x: -18 + i * 6, y: 5, z: 13.2, w: 3.2, h: 3, d: 0.2, emissive: 0xffd08a, emissiveIntensity: 0.8 });
    }
    builder.cyl(venueGroup, 0x38424a, { x: 22, y: 12, z: 14, r: 0.16, h: 24 });
    builder.boxAt(venueGroup, 0x9a4a4a, { x: 22, y: 22, z: 14, w: 5, h: 2.4, d: 0.1 });
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.8 }, 8);
  } else if (kind === 'pier') {
    builder.boxAt(venueGroup, 0x1e2830, { x: -6, y: 5, z: 0, w: 34, h: 10, d: 22 });
    builder.boxAt(venueGroup, 0x2a343c, { x: -6, y: 10.4, z: 0, w: 38, h: 1, d: 26 });
    builder.boxAt(venueGroup, 0x20282f, { x: 10, y: 0.8, z: 26, w: 18, h: 1.6, d: 54 });
    for (let i = 0; i < 8; i += 1) {
      builder.cyl(venueGroup, 0x2f3a42, { x: 2 + (i % 2) * 16, y: -1, z: 8 + i * 6, r: 0.5, h: 4 });
    }
    builder.boxAt(venueGroup, 0x2c3a44, { x: 18, y: 3, z: 46, w: 12, h: 3.4, d: 22 });
    builder.boxAt(venueGroup, 0x3d4b55, { x: 18, y: 6, z: 46, w: 8, h: 3, d: 14 });
    for (const x of [-22, 4]) {
      builder.cyl(venueGroup, 0x33404a, { x, y: 14, z: 26, r: 0.5, h: 28 });
      builder.boxAt(venueGroup, 0xffe3b0, { x, y: 28, z: 26, w: 5, h: 1.4, d: 3, emissive: 0xffd08a, emissiveIntensity: 1.2 });
    }
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.7 }, 9);
  } else if (kind === 'checkpoint') {
    builder.boxAt(venueGroup, 0x1f272e, { x: -6, y: 3, z: 0, w: 16, h: 6, d: 10 });
    builder.boxAt(venueGroup, 0x1f272e, { x: 12, y: 3, z: 6, w: 10, h: 6, d: 8 });
    for (const x of [-16, 24]) {
      builder.boxAt(venueGroup, 0x3a4550, { x, y: 3, z: 12, w: 1, h: 6, d: 1 });
      builder.boxAt(venueGroup, 0xd9d4c5, { x, y: 4, z: 12, w: 10, h: 0.4, d: 0.4, ry: 0.1 });
    }
    for (let i = 0; i < 10; i += 1) {
      builder.boxAt(venueGroup, 0x333d45, { x: -30 + i * 5, y: 1.4, z: -20, w: 0.2, h: 2.8, d: 0.2 });
    }
    builder.boxAt(venueGroup, 0x2a333b, { x: -30, y: 1.8, z: -20, w: 50, h: 0.12, d: 0.12 });
    addVenueSign(builder, venueGroup, { ...venue, x: 0, z: venue.radius * 0.85 }, 8);
  } else if (kind === 'relay') {
    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2;
      const x = Math.cos(angle) * 7;
      const z = Math.sin(angle) * 7;
      builder.add(venueGroup, new THREE.CylinderGeometry(0.3, 0.8, 62, 6), builder.mat(0x39434c, { metalness: 0.6, roughness: 0.5 }), {
        x: x * 0.4, y: 31, z: z * 0.4, rx: Math.cos(angle) * 0.08, rz: Math.sin(angle) * -0.08,
      });
    }
    for (let i = 1; i < 8; i += 1) {
      const y = i * 7.6;
      const scale = 1 - i * 0.09;
      builder.boxAt(venueGroup, 0x39434c, { x: 0, y, z: 0, w: 14 * scale, h: 0.3, d: 0.3, ry: (i % 2) * Math.PI / 2 });
    }
    builder.cyl(venueGroup, 0x39434c, { x: 0, y: 64, z: 0, r: 0.2, h: 8 });
    builder.add(venueGroup, new THREE.ConeGeometry(3.4, 2, 14), builder.mat(0x4a5560), { x: 3, y: 32, z: 0, rz: 0.8 });
    builder.add(venueGroup, new THREE.ConeGeometry(3, 1.8, 14), builder.mat(0x4a5560), { x: -3, y: 26, z: 2, rz: -0.8 });
    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xff4d4d, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    beacon.position.set(0, 68, 0);
    beacon.scale.set(14, 14, 1);
    venueGroup.add(beacon);
    fx.relayBeacon = beacon;
  } else if (kind === 'newsroom') {
    const roomY = NEWSROOM.y;
    builder.boxAt(venueGroup, 0x1d252c, { x: 0, y: 26, z: 6, w: 30, h: 52, d: 14 });
    for (let i = 0; i < 8; i += 1) {
      builder.boxAt(venueGroup, 0xffdca6, { x: -12 + i * 3.4, y: 20, z: -1.2, w: 2, h: 1.4, d: 0.3, emissive: 0xffc070, emissiveIntensity: 1.1 });
    }
    // glass studio box, matching the interior room
    const glass = new THREE.MeshStandardMaterial({
      color: 0x0d2734,
      transparent: true,
      opacity: 0.2,
      roughness: 0.1,
      metalness: 0.9,
      emissive: 0x2a3a46,
      emissiveIntensity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shell = new THREE.Mesh(new THREE.BoxGeometry(NEWSROOM.width + 2, NEWSROOM.height + 1, NEWSROOM.depth + 2), glass);
    shell.position.set(0, roomY + NEWSROOM.height / 2, 0);
    venueGroup.add(shell);
    builder.boxAt(venueGroup, 0x1a2229, { x: 0, y: roomY + NEWSROOM.height + 0.8, z: 0, w: NEWSROOM.width + 4, h: 1.2, d: NEWSROOM.depth + 4 });
    for (let i = 0; i <= 10; i += 1) {
      builder.boxAt(venueGroup, 0x2c353d, {
        x: -NEWSROOM.width / 2 + i * (NEWSROOM.width / 10),
        y: roomY + NEWSROOM.height / 2,
        z: -NEWSROOM.depth - 1,
        w: 0.5, h: NEWSROOM.height, d: 0.5,
      });
    }
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 4),
      new THREE.MeshBasicMaterial({ map: signTexture(['KBX 9'], { width: 512, height: 128, fg: '#ffcf8a', border: '#ffb347', bg: '#080c0f' }), transparent: true }),
    );
    sign.position.set(0, roomY + NEWSROOM.height + 6, -NEWSROOM.depth - 1.4);
    venueGroup.add(sign);
    builder.cyl(venueGroup, 0x3b464f, { x: 10, y: roomY + NEWSROOM.height + 8, z: 0, r: 0.3, h: 14 });
    builder.add(venueGroup, new THREE.ConeGeometry(4, 1.6, 16), builder.mat(0x3b464f), { x: 10, y: roomY + NEWSROOM.height + 14, z: 0, rx: Math.PI / 2 });
    for (let i = 0; i < 6; i += 1) {
      builder.boxAt(venueGroup, 0xffc98a, { x: -8 + i * 3, y: 2.4, z: 13.2, w: 1.6, h: 1, d: 0.2, emissive: 0xffb066, emissiveIntensity: 0.8 });
    }
  }

  return { group: venueGroup, lights, accent };
}

/* -------------------------------------------------------------------------- */
/* crowds, effects, markers                                                    */
/* -------------------------------------------------------------------------- */

function buildCrowd(group, rng) {
  const capacity = 760;
  const venues = VENUES.filter((venue) => venue.id !== 'broadcast' && venue.id !== 'relay');
  const perVenue = Math.floor(capacity / venues.length);
  const geometry = new THREE.CapsuleGeometry(0.32, 1.05, 2, 5);
  const materialInstance = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const mesh = new THREE.InstancedMesh(geometry, materialInstance, capacity);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const palette = [0x8d6b5a, 0x4a5f72, 0x7a3f46, 0xa38c6a, 0x3f5a4c, 0x6b5f80, 0xb0a08a, 0x2f4658];
  const bases = [];
  const colors = new THREE.Color();
  let index = 0;
  venues.forEach((venue) => {
    for (let i = 0; i < perVenue; i += 1) {
      const angle = rng.float(0, Math.PI * 2);
      const radius = Math.sqrt(rng.float(0.02, 1)) * venue.radius * 0.62;
      bases.push({
        index,
        venueId: venue.id,
        x: venue.x + Math.cos(angle) * radius,
        z: venue.z + Math.sin(angle) * radius,
        bob: rng.float(0, Math.PI * 2),
        speed: rng.float(0.6, 1.6),
        scale: rng.float(0.85, 1.15),
      });
      colors.setHex(rng.pick(palette));
      mesh.setColorAt(index, colors);
      index += 1;
    }
  });
  mesh.frustumCulled = false;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(mesh);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const position = new THREE.Vector3();
  const activity = new Map();
  const venueIndex = new Map();

  return {
    update(sim, time, dt) {
      activity.clear();
      for (const venue of venues) {
        const state = sim.venueActivity(venue.id);
        activity.set(venue.id, clamp(state.crowd * 0.95 + 0.08, 0, 1));
      }
      venueIndex.clear();
      for (const base of bases) {
        const idx = venueIndex.get(base.venueId) ?? 0;
        venueIndex.set(base.venueId, idx + 1);
        const active = activity.get(base.venueId) ?? 0.1;
        const visible = idx < Math.floor(perVenue * active);
        if (!visible) {
          scale.set(0.001, 0.001, 0.001);
          position.set(base.x, -50, base.z);
        } else {
          const wander = Math.sin(time * base.speed + base.bob) * 1.6;
          position.set(base.x + wander, 0.9 + Math.abs(Math.sin(time * 2 + base.bob)) * 0.12, base.z + Math.cos(time * base.speed * 0.7 + base.bob) * 1.4);
          scale.set(base.scale, base.scale, base.scale);
        }
        quaternion.setFromAxisAngle(Y_AXIS, base.bob + time * 0.1);
        matrix.compose(position, quaternion, scale);
        mesh.setMatrixAt(base.index, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function buildEffects(group, rng) {
  // A private stream keeps spark timing reproducible instead of reading the
  // global Math.random from a hot render loop.
  const sparkRng = new Rng(0x9e3779b9);
  // Smoke and fire
  const smokeCount = 260;
  const smokePositions = new Float32Array(smokeCount * 3);
  const smokeSeeds = [];
  for (let i = 0; i < smokeCount; i += 1) {
    smokeSeeds.push({ life: rng.float(0, 1), speed: rng.float(0.08, 0.22), drift: rng.float(-1, 1) });
    smokePositions[i * 3] = 0;
    smokePositions[i * 3 + 1] = -40;
    smokePositions[i * 3 + 2] = 0;
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePositions, 3));
  const smokeMat = new THREE.PointsMaterial({
    size: 16,
    map: smokeTexture(),
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    color: 0x9aa0a4,
    sizeAttenuation: true,
    blending: THREE.NormalBlending,
  });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  smoke.frustumCulled = false;
  group.add(smoke);

  const fire = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: 0xff7a2f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  fire.scale.set(50, 40, 1);
  group.add(fire);

  // Sky lanterns and fireworks
  const lanternCount = 90;
  const lanternPositions = new Float32Array(lanternCount * 3);
  const lanternSeeds = [];
  for (let i = 0; i < lanternCount; i += 1) {
    lanternSeeds.push({ life: rng.float(0, 1), speed: rng.float(0.025, 0.06), dx: rng.float(-30, 30), dz: rng.float(-20, 20) });
  }
  const lanternGeo = new THREE.BufferGeometry();
  lanternGeo.setAttribute('position', new THREE.BufferAttribute(lanternPositions, 3));
  const lanterns = new THREE.Points(
    lanternGeo,
    new THREE.PointsMaterial({
      size: 5,
      map: glowTexture(),
      color: 0xffc978,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  lanterns.frustumCulled = false;
  group.add(lanterns);

  const sparkCount = 240;
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparks = [];
  for (let i = 0; i < sparkCount; i += 1) {
    sparks.push({
      active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0,
    });
    sparkPositions[i * 3 + 1] = -100;
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = new THREE.PointsMaterial({
    size: 4,
    map: glowTexture(),
    color: 0xffd9a0,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  group.add(sparkPoints);

  // Emergency strobes
  const strobeCount = 60;
  const strobePositions = new Float32Array(strobeCount * 3);
  const strobeColors = new Float32Array(strobeCount * 3);
  for (let i = 0; i < strobeCount; i += 1) {
    strobePositions[i * 3 + 1] = -50;
    const red = i % 2 === 0;
    strobeColors[i * 3] = red ? 1 : 0.2;
    strobeColors[i * 3 + 1] = red ? 0.16 : 0.4;
    strobeColors[i * 3 + 2] = red ? 0.16 : 1;
  }
  const strobeGeo = new THREE.BufferGeometry();
  strobeGeo.setAttribute('position', new THREE.BufferAttribute(strobePositions, 3));
  strobeGeo.setAttribute('color', new THREE.BufferAttribute(strobeColors, 3));
  const strobes = new THREE.Points(
    strobeGeo,
    new THREE.PointsMaterial({
      size: 7,
      map: glowTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  strobes.frustumCulled = false;
  group.add(strobes);

  const waterSheens = new Map();
  for (const venue of VENUES) {
    if (!['promenade', 'pier', 'market', 'school', 'hospital'].includes(venue.id)) continue;
    const sheen = new THREE.Mesh(
      new THREE.PlaneGeometry(venue.radius * 1.5, venue.radius * 1.2),
      new THREE.MeshBasicMaterial({ color: 0x2f7a8c, transparent: true, opacity: 0, depthWrite: false }),
    );
    sheen.rotation.x = -Math.PI / 2;
    sheen.userData.dynamic = true;
    sheen.position.set(venue.x, 0.35, venue.z);
    group.add(sheen);
    waterSheens.set(venue.id, sheen);
  }

  return {
    update(sim, time, dt) {
      // Smoke follows the most active smoky venue.
      let smokeVenue = null;
      let smokeLevel = 0;
      let lanternVenue = null;
      let lanternLevel = 0;
      let alarmVenue = null;
      let alarmLevel = 0;
      let sparkVenue = null;
      let sparkLevel = 0;
      for (const venue of VENUES) {
        const activity = sim.venueActivity(venue.id);
        if (activity.smoke > smokeLevel) {
          smokeLevel = activity.smoke;
          smokeVenue = venue;
        }
        if (activity.lights > lanternLevel) {
          lanternLevel = activity.lights;
          lanternVenue = venue;
        }
        if (activity.alarm > alarmLevel) {
          alarmLevel = activity.alarm;
          alarmVenue = venue;
        }
        if (activity.flare > sparkLevel) {
          sparkLevel = activity.flare;
          sparkVenue = venue;
        }
        const sheen = waterSheens.get(venue.id);
        if (sheen) {
          sheen.material.opacity = clamp(activity.water * 0.55, 0, 0.55);
          sheen.position.y = 0.35 + Math.sin(time + venue.x) * 0.05;
        }
      }
      if (smokeVenue) {
        const attr = smoke.geometry.attributes.position;
        smokeSeeds.forEach((seed, index) => {
          seed.life += seed.speed * dt;
          if (seed.life > 1.5) seed.life -= 1.5;
          const life = seed.life;
          const spread = 16 + life * 26;
          const x = smokeVenue.x + Math.cos(index * 2.4) * spread + seed.drift * life * 22;
          const y = 8 + life * 54 + (index % 7);
          const z = smokeVenue.z + Math.sin(index * 1.7) * spread + time * 2;
          attr.setXYZ(index, x, y, z);
        });
        attr.needsUpdate = true;
        smokeMat.opacity = clamp(smokeLevel * 0.5, 0, 0.6);
        fire.position.set(smokeVenue.x, 6, smokeVenue.z);
        fire.material.opacity = clamp(smokeLevel * 0.75, 0, 0.8);
      } else {
        smokeMat.opacity = 0;
        fire.material.opacity = 0;
      }

      if (lanternVenue) {
        const attr = lanterns.geometry.attributes.position;
        lanternSeeds.forEach((seed, index) => {
          seed.life += seed.speed * dt;
          if (seed.life > 1) seed.life -= 1;
          const life = seed.life;
          attr.setXYZ(
            index,
            lanternVenue.x + seed.dx + life * 30,
            4 + life * 70,
            lanternVenue.z + seed.dz + life * 10,
          );
        });
        attr.needsUpdate = true;
        lanterns.material.opacity = clamp(lanternLevel * 0.85, 0, 0.9);
      } else {
        lanterns.material.opacity = 0;
      }

      if (sparkVenue) {
        sparkMat.opacity = 0.9;
        if (sparkRng.chance(dt * 3.2 * clamp(sparkLevel, 0, 1))) {
          const spark = sparks.find((entry) => !entry.active);
          if (spark) {
            spark.active = true;
            spark.x = sparkVenue.x + sparkRng.float(-25, 25);
            spark.y = sparkRng.float(24, 50);
            spark.z = sparkVenue.z + sparkRng.float(-20, 20);
            spark.vx = sparkRng.float(-14, 14);
            spark.vy = sparkRng.float(10, 36);
            spark.vz = sparkRng.float(-14, 14);
            spark.life = sparkRng.float(1.4, 2.4);
          }
        }
      }
      const sparkAttr = sparkPoints.geometry.attributes.position;
      sparks.forEach((spark, index) => {
        if (!spark.active) {
          sparkAttr.setXYZ(index, 0, -100, 0);
          return;
        }
        spark.life -= dt;
        if (spark.life <= 0) {
          spark.active = false;
          sparkAttr.setXYZ(index, 0, -100, 0);
          return;
        }
        spark.vy -= dt * 9;
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        spark.z += spark.vz * dt;
        sparkAttr.setXYZ(index, spark.x, spark.y, spark.z);
      });
      sparkAttr.needsUpdate = true;

      if (alarmVenue) {
        const attr = strobes.geometry.attributes.position;
        for (let i = 0; i < strobeCount; i += 1) {
          const angle = (i / strobeCount) * Math.PI * 2 + time * 3;
          const radius = 12 + (i % 4) * 5;
          attr.setXYZ(
            i,
            alarmVenue.x + Math.cos(angle) * radius,
            6 + (i % 3) * 4,
            alarmVenue.z + Math.sin(angle) * radius,
          );
        }
        attr.needsUpdate = true;
        strobes.material.opacity = clamp(0.25 + Math.abs(Math.sin(time * 6)) * alarmLevel, 0, 1);
      } else {
        strobes.material.opacity = 0;
      }
    },
  };
}

function buildLabels(group, venues) {
  const labels = new Map();
  for (const venue of venues) {
    if (venue.id === 'broadcast') continue;
    const texture = signTexture([venue.short], {
      width: 512,
      height: 96,
      bg: 'rgba(6,10,13,0.72)',
      fg: '#e9e3d3',
      border: venue.accent,
      glow: false,
      width2: 0,
    });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }));
    sprite.position.set(venue.x, 46, venue.z);
    sprite.scale.set(34, 6.4, 1);
    sprite.userData.venueId = venue.id;
    group.add(sprite);
    labels.set(venue.id, sprite);
  }
  return labels;
}

function buildMarkers(group, reporters) {
  const markers = new Map();
  for (const def of reporters) {
    const marker = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.4, 24),
      new THREE.MeshBasicMaterial({ color: def.colour, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    marker.add(ring);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(1.4, 10, 8),
      new THREE.MeshBasicMaterial({ color: def.colour }),
    );
    dot.position.y = 2.2;
    marker.add(dot);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 12, 6),
      new THREE.MeshBasicMaterial({ color: def.colour, transparent: true, opacity: 0.35 }),
    );
    beam.position.y = 8;
    marker.add(beam);
    marker.position.set(0, 60, 480);
    marker.userData.dynamic = true;
    group.add(marker);
    markers.set(def.id, marker);
  }
  return markers;
}

function buildSelectionRing(group) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(10, 13, 40),
    new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  ring.userData.dynamic = true;
  group.add(ring);
  return ring;
}

/* -------------------------------------------------------------------------- */
/* main factory                                                                */
/* -------------------------------------------------------------------------- */

export function createCity({ sim }) {
  const rng = new Rng(0x51c17);
  const group = new THREE.Group();
  group.name = 'city';
  const builder = new Builder(group);
  const fx = {};

  const sky = buildSky(group, rng);
  buildGround(builder, group);
  const river = buildRiver(builder, group);
  buildStreets(builder, group);
  buildBuildings(builder, group, rng);
  const traffic = buildTraffic(group, rng);
  const trams = buildTrams(group, rng);
  const ferry = buildFerry(group);
  const crowd = buildCrowd(group, rng);
  const effects = buildEffects(group, rng);

  const venueGroups = new Map();
  for (const venue of VENUES) {
    const built = buildVenue(builder, group, venue, rng, fx);
    venueGroups.set(venue.id, built);
  }

  const labels = buildLabels(group, VENUES);
  const markers = buildMarkers(group, sim.reporters.agents.map((agent) => agent.def));
  const selectionRing = buildSelectionRing(group);
  // Everything reachable by an animation or a pick stays unbaked.
  const protect = new Set([
    selectionRing,
    ...Object.values(fx),
    ...Object.values(markers),
    ...Array.from(venueGroups.values()).flatMap((entry) => entry.lights),
  ]);

  // Pick targets for venue selection.
  const picks = [];
  for (const venue of VENUES) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(venue.radius * 0.55, venue.radius * 0.55, 60, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    mesh.position.set(venue.x, 30, venue.z);
    mesh.userData.venueId = venue.id;
    group.add(mesh);
    picks.push(mesh);
  }

  const pickables = picks;
  for (const pick of picks) protect.add(pick);
  const batching = mergeStatic(group, { protect });
  let selectedVenueId = null;

  function updateVenueFx(state) {
    // Arena floodlights and screens
    const arena = sim.venueActivity('arena');
    if (fx.arenaScreen) {
      const intensity = 0.4 + arena.flare * 2.4;
      fx.arenaScreen.material.color.setHSL(0.35 + arena.flare * 0.08, 0.5, 0.16 + arena.flare * 0.35);
      fx.arenaScreen.material.color.multiplyScalar(1);
      fx.arenaScreen.material.opacity = 1;
      fx.arenaScreen.material.needsUpdate = true;
      if (fx.arenaScreen.material.emissive) fx.arenaScreen.material.emissiveIntensity = intensity;
    }
    const arenaGroup = venueGroups.get('arena');
    if (arenaGroup) {
      for (const light of arenaGroup.lights) {
        light.material.emissiveIntensity = 0.4 + arena.flare * 2.6;
      }
    }
    if (fx.fountainWater) {
      const plaza = sim.venueActivity('plaza');
      fx.fountainWater.material.emissiveIntensity = 0.35 + plaza.flare * 0.9;
    }
    if (fx.relayBeacon) {
      const relay = sim.venueActivity('relay');
      fx.relayBeacon.material.opacity = relay.alarm > 0.2 ? 0.35 + Math.abs(Math.sin(state.time * 6)) * 0.9 : 0.55;
    }
  }

  function updateMarkers(state) {
    for (const agent of sim.reporters.agents) {
      const marker = markers.get(agent.id);
      if (!marker) continue;
      const visible = agent.state !== 'available';
      marker.userData.cityActive = visible;
      marker.visible = visible;
      if (!visible) continue;
      marker.position.set(agent.x, 0.6, agent.z);
      marker.children[0].rotation.z = state.time * 0.6;
      marker.children[1].material.color.setHex(
        agent.state === 'scene' ? 0x7ee0a8 : 0xffd166,
      );
    }
    if (selectedVenueId) {
      const venue = VENUE_BY_ID.get(selectedVenueId);
      selectionRing.visible = Boolean(venue);
      if (venue) {
        selectionRing.position.set(venue.x, 0.4, venue.z);
        selectionRing.rotation.z = state.time * 0.25;
        const scale = 1 + Math.sin(state.time * 2) * 0.03;
        selectionRing.scale.set(scale, 1, scale);
      }
    } else {
      selectionRing.visible = false;
    }
  }

  function update(simInstance, dt, time, progress) {
    sky.update(progress);
    river.update(time, progress);
    const state = { time, progress };
    const central = simInstance.venueActivity('central');
    const trafficHold = clamp(1 - central.traffic * 0.7, 0.25, 1);
    traffic.update(dt, time, trafficHold);
    trams.update(dt, clamp(1 - central.traffic * 0.85, 0.08, 1));
    const pier = simInstance.venueActivity('pier');
    const promenade = simInstance.venueActivity('promenade');
    ferry.update(dt, pier.alarm + promenade.alarm > 0.3 ? 0.08 : 1);
    crowd.update(simInstance, time, dt);
    effects.update(simInstance, time, dt);
    updateVenueFx(state);
    updateMarkers(state);
  }

  function setSelectedVenue(venueId) {
    selectedVenueId = venueId;
  }

  function setLabelsVisible(visible) {
    for (const sprite of labels.values()) sprite.visible = visible;
  }

  return {
    group,
    venueGroups,
    pickables,
    labels,
    markers,
    batching,
    update,
    setSelectedVenue,
    setLabelsVisible,
    river,
    sky,
  };
}
