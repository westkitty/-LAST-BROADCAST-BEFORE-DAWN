/**
 * The newsroom interior.
 *
 * A raised glass studio and working newsroom above the south bank: anchor
 * desk, assignment pod with live monitor bank, illuminated switchboard,
 * audience-response wall, clocks, tape racks, staff, and a panoramic window
 * onto the district. All interior objects live on layer 1.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { NEWSROOM, SESSION } from '../sim/world.js';
import { clamp } from '../core/util.js';
import {
  carpetTexture,
  newsroomWallTexture,
  signTexture,
  graphicPanelTexture,
} from './textures.js';

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.16,
    ...options,
  });
}

function box(w, h, d, materialInstance, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), materialInstance);
  mesh.position.set(x, y, z);
  return mesh;
}

function createFigure({ shirt = 0x35505f, skin = 0x8a6a56, seated = false, hair = 0x1c1a18, height = 1 }) {
  const group = new THREE.Group();
  const shirtMat = mat(shirt, { roughness: 0.92 });
  const skinMat = mat(skin, { roughness: 0.85 });
  const hairMat = mat(hair, { roughness: 0.95 });
  const trousers = mat(0x22292f, { roughness: 0.95 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.23, seated ? 0.5 : 0.62, 4, 8), shirtMat);
  torso.position.y = seated ? 1.02 : 1.14;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), skinMat);
  head.position.y = seated ? 1.49 : 1.62;
  group.add(head);

  const hairMesh = new THREE.Mesh(new THREE.SphereGeometry(0.163, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hairMesh.position.y = seated ? 1.51 : 1.64;
  group.add(hairMesh);

  const armGeo = new THREE.CapsuleGeometry(0.06, 0.46, 3, 6);
  const armL = new THREE.Mesh(armGeo, shirtMat);
  armL.position.set(-0.28, seated ? 1.0 : 1.12, 0);
  armL.rotation.z = 0.12;
  group.add(armL);
  const armR = new THREE.Mesh(armGeo, shirtMat);
  armR.position.set(0.28, seated ? 1.0 : 1.12, 0);
  armR.rotation.z = -0.12;
  group.add(armR);

  if (!seated) {
    const legGeo = new THREE.CapsuleGeometry(0.075, 0.62, 3, 6);
    for (const x of [-0.12, 0.12]) {
      const leg = new THREE.Mesh(legGeo, trousers);
      leg.position.set(x, 0.42, 0);
      group.add(leg);
    }
  } else {
    for (const x of [-0.12, 0.12]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.5), trousers);
      leg.position.set(x, 0.5, 0.2);
      group.add(leg);
    }
  }

  group.scale.setScalar(height);
  group.userData.arms = [armL, armR];
  group.userData.head = head;
  return group;
}

function createMonitorBank({ getFeedTexture }) {
  const monitors = [];
  const group = new THREE.Group();
  const frameMat = mat(0x11161a, { roughness: 0.6, metalness: 0.4 });
  const screenMat = () => new THREE.MeshBasicMaterial({ color: 0x0c1a24, toneMapped: false });

  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 2; col += 1) {
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.32), screenMat());
      screen.position.set(-1.35 + col * 2.85, 1.7 + row * 1.55, 0.03);
      const frame = box(2.45, 1.46, 0.12, frameMat, screen.position.x, screen.position.y, 0);
      group.add(frame, screen);
      monitors.push({ screen, feedId: null, row, col });
    }
  }
  // Wide production monitor
  const wide = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 2.2), screenMat());
  wide.position.set(0.05, 6.35, 0.04);
  group.add(box(5.3, 2.36, 0.14, frameMat, 0.05, 6.35, 0), wide);
  monitors.push({ screen: wide, feedId: null, row: 'wide', col: 0 });
  return { group, monitors };
}

export function createNewsroom({ getFeedTexture }) {
  const group = new THREE.Group();
  group.name = 'newsroom';
  group.position.set(NEWSROOM.x, NEWSROOM.y, NEWSROOM.z);

  const width = NEWSROOM.width;
  const depth = NEWSROOM.depth;
  const height = NEWSROOM.height;

  const wallMat = mat(0x1a2126, { map: newsroomWallTexture(), roughness: 0.9 });
  const floorMat = mat(0x1c2328, { map: carpetTexture(), roughness: 0.98 });
  const ceilingMat = mat(0x141a1e, { roughness: 0.95 });
  const trimMat = mat(0x2b343b, { metalness: 0.5, roughness: 0.5 });
  const woodMat = mat(0x3a2c22, { roughness: 0.7, metalness: 0.16 });

  // Shell
  const floor = box(width, 0.35, depth, floorMat, 0, -0.18, 0);
  group.add(floor);
  const ceiling = box(width, 0.35, depth, ceilingMat, 0, height + 0.16, 0);
  group.add(ceiling);
  group.add(box(width, height, 0.3, wallMat, 0, height / 2, depth / 2 - 0.15));
  group.add(box(0.3, height, depth, wallMat, -width / 2 + 0.15, height / 2, 0));
  group.add(box(0.3, height, depth, wallMat, width / 2 - 0.15, height / 2, 0));

  // Window wall
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9fc3d0,
    transparent: true,
    opacity: 0.12,
    roughness: 0.08,
    metalness: 0.7,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.6, height - 1.4), glassMat);
  glass.position.set(0, 4.6, -depth / 2 + 0.12);
  group.add(glass);
  group.add(box(width, 0.5, 0.6, trimMat, 0, 0.55, -depth / 2 + 0.3));
  group.add(box(width, 0.35, 0.4, trimMat, 0, 8.7, -depth / 2 + 0.2));
  for (let i = 0; i <= 12; i += 1) {
    const x = -width / 2 + 0.4 + i * ((width - 0.8) / 12);
    group.add(box(0.16, height - 1.2, 0.28, trimMat, x, 4.7, -depth / 2 + 0.22));
  }
  group.add(box(width - 1, 0.14, 0.3, trimMat, 0, 3.1, -depth / 2 + 0.24));

  // Ceiling beams and warm strip
  for (let i = 0; i < 5; i += 1) {
    group.add(box(width, 0.26, 0.5, trimMat, 0, height - 0.35, -7 + i * 3.8));
  }
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xffbf7a, emissive: 0xffa754, emissiveIntensity: 1.2 });
  for (const x of [-width / 2 + 2.4, width / 2 - 2.4]) {
    group.add(box(0.3, 0.08, depth - 4, stripMat, x, height - 0.55, 0));
  }

  // Anchor desk
  const desk = box(10.6, 1.9, 3.1, woodMat, 1.2, 0.95, -0.6);
  group.add(desk);
  const deskTop = new THREE.MeshStandardMaterial({ color: 0x171d21, roughness: 0.35, metalness: 0.3 });
  group.add(box(11, 0.12, 3.5, deskTop, 1.2, 1.95, -0.6));
  group.add(box(10.4, 1.2, 0.16, mat(0x2c2119, { roughness: 0.8 }), 1.2, 1.05, 1.02));
  const logo = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 1.05),
    new THREE.MeshBasicMaterial({
      map: signTexture(['KBX 9', 'CALDER BAY'], { width: 512, height: 160, fg: '#ffd9a1', border: '#ffb347', bg: '#12100d' }),
      transparent: true,
      toneMapped: false,
    }),
  );
  logo.position.set(1.2, 1.05, 1.12);
  group.add(logo);

  // Anchor and guest chair
  const anchor = createFigure({ shirt: 0x334b5a, skin: 0x9a7157, seated: true, hair: 0x241f1b });
  anchor.position.set(1.4, 0, -2.1);
  anchor.rotation.y = 0.05;
  group.add(anchor);
  const guest = createFigure({ shirt: 0x5c3f46, skin: 0x6d4f3d, seated: true, hair: 0x141210 });
  guest.position.set(-3.1, 0, -2.1);
  guest.rotation.y = 0.1;
  group.add(guest);
  const chairMat = mat(0x141a1e, { roughness: 0.9 });
  for (const x of [1.4, -3.1]) {
    group.add(box(0.9, 0.14, 0.9, chairMat, x, 0.6, -1.9));
    group.add(box(0.9, 1.1, 0.16, chairMat, x, 1.1, -1.5));
  }

  // Assignment pod
  const pod = new THREE.Group();
  pod.position.set(9.2, 0, 1.2);
  pod.rotation.y = -Math.PI / 2;
  const podDesk = box(8.6, 0.18, 3.3, deskTop, 0, 1.02, 0);
  pod.add(podDesk);
  pod.add(box(8.6, 0.9, 0.16, mat(0x1a2228), 0, 0.5, 1.55));
  for (const x of [-3.6, 0, 3.6]) {
    pod.add(box(0.5, 0.9, 2.6, trimMat, x, 0.45, 0));
  }
  const bank = createMonitorBank({ getFeedTexture });
  bank.group.position.set(0, 0, -1.1);
  pod.add(bank.group);
  group.add(pod);
  const monitors = bank.monitors;

  // Staff at the pod
  const podStaff = [];
  for (let i = 0; i < 2; i += 1) {
    const figure = createFigure({
      shirt: i === 0 ? 0x3f5a66 : 0x4b4a3f,
      skin: i === 0 ? 0x8d6a52 : 0xb08a6d,
      seated: true,
      hair: i === 0 ? 0x1d1a18 : 0x3a2a1e,
    });
    figure.position.set(7.4, 0, -1.6 + i * 3.6);
    figure.rotation.y = -Math.PI / 2 + (i === 0 ? 0.2 : -0.15);
    group.add(figure);
    podStaff.push(figure);
  }

  // Switchboard
  const switchGroup = new THREE.Group();
  switchGroup.position.set(-11.4, 0, 3.4);
  switchGroup.rotation.y = 0.5;
  switchGroup.add(box(8.4, 1.1, 3.1, mat(0x1f262b, { metalness: 0.4 }), 0, 0.55, 0));
  const panel = box(8.2, 0.18, 2.6, mat(0x121719), 0, 1.16, 0);
  panel.rotation.x = -0.18;
  switchGroup.add(panel);
  const channelButtons = [];
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      const button = box(0.82, 0.13, 0.52, new THREE.MeshStandardMaterial({
        color: 0x2a333a,
        emissive: 0x5fd3c8,
        emissiveIntensity: 0.4,
      }), -2.9 + col * 1.15, 1.28 + row * 0.14, -0.7 + row * 0.34);
      switchGroup.add(button);
      channelButtons.push(button);
    }
  }
  const reporterKeys = [];
  for (let i = 0; i < 6; i += 1) {
    const key = box(1.1, 0.16, 0.6, new THREE.MeshStandardMaterial({
      color: 0x241f20,
      emissive: 0xffb347,
      emissiveIntensity: 0.5,
    }), -2.9 + i * 1.16, 1.72, 1.05);
    switchGroup.add(key);
    reporterKeys.push(key);
  }
  group.add(switchGroup);
  const switchOperator = createFigure({ shirt: 0x44483c, skin: 0x8f6a4f, seated: false, hair: 0x2c211b });
  switchOperator.position.set(-11.6, 0, 1.3);
  switchOperator.rotation.y = 0.55;
  group.add(switchOperator);

  // Producer desk left of centre
  const prodDesk = new THREE.Group();
  prodDesk.position.set(-6.4, 0, 6.4);
  prodDesk.add(box(6.2, 0.12, 2.2, deskTop, 0, 1.0, 0));
  for (const x of [-2.6, 2.6]) prodDesk.add(box(0.2, 1, 1.8, trimMat, x, 0.5, 0));
  for (let i = 0; i < 4; i += 1) {
    prodDesk.add(box(0.9, 0.06, 0.6, mat(0xd8d2c0, { roughness: 1 }), -2 + (i % 2) * 1.2, 1.06, -0.4 + Math.floor(i / 2) * 0.5));
  }
  group.add(prodDesk);
  const producer = createFigure({ shirt: 0x2f4149, skin: 0x7c5943, seated: true, hair: 0x171412 });
  producer.position.set(-6.2, 0, 8.1);
  producer.rotation.y = Math.PI;
  group.add(producer);

  // Camera operator and studio camera prop
  const cameraOp = createFigure({ shirt: 0x252d33, skin: 0x8a664e, seated: false, hair: 0x1b1815 });
  cameraOp.position.set(5.8, 0, 6.2);
  cameraOp.rotation.y = -0.6;
  group.add(cameraOp);
  const rigGroup = new THREE.Group();
  rigGroup.position.set(4.9, 0, 7.2);
  rigGroup.rotation.y = -0.35;
  rigGroup.add(box(0.12, 1.3, 0.12, trimMat, 0, 0.65, 0));
  rigGroup.add(box(0.72, 0.42, 1.1, mat(0x1a2025, { metalness: 0.5 }), 0, 1.48, 0));
  rigGroup.add(box(0.3, 0.3, 0.36, mat(0x111619), 0, 1.46, 0.7));
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.3, 12), mat(0x2b333a, { metalness: 0.6 }));
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 1.48, 0.9);
  rigGroup.add(lens);
  group.add(rigGroup);

  // Walking producer
  const walker = createFigure({ shirt: 0x39404a, skin: 0xb08a6d, seated: false, hair: 0x241f1b });
  walker.position.set(-2, 0, 7.6);
  group.add(walker);

  // Audience response wall (east wall) - four vertical bars
  const audiencePanel = new THREE.Group();
  audiencePanel.position.set(width / 2 - 0.3, 0, 2.6);
  audiencePanel.rotation.y = -Math.PI / 2;
  const metrics = [
    { key: 'accuracy', label: 'ACCURACY', color: 0x64d9d0 },
    { key: 'completeness', label: 'COMPLETENESS', color: 0xffb347 },
    { key: 'relevance', label: 'RELEVANCE', color: 0xff8fb8 },
    { key: 'trust', label: 'TRUST', color: 0x8ee6a0 },
  ];
  const audienceTiles = [];
  metrics.forEach((metric, index) => {
    const x = -2.1 + index * 1.4;
    audiencePanel.add(new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.34),
      new THREE.MeshBasicMaterial({
        map: signTexture([metric.label], { width: 256, height: 64, bg: '#0b1114', fg: '#e8e2d4', border: null, glow: false }),
        transparent: true,
        toneMapped: false,
      }),
    ).translateX(x).translateY(7.5));
    for (let segment = 0; segment < 8; segment += 1) {
      const tileMat = new THREE.MeshBasicMaterial({ color: 0x20282c, toneMapped: false });
      const tile = box(0.92, 0.44, 0.12, tileMat, x, 1.6 + segment * 0.6, 0);
      audiencePanel.add(tile);
      audienceTiles.push({ tile, metric: metric.key, color: metric.color, segment });
    }
  });
  const confidenceSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 1.5),
    new THREE.MeshBasicMaterial({ map: graphicPanelTexture(['AUDIENCE 00', 'KBX 9 / NIGHT DESK']), transparent: true, toneMapped: false }),
  );
  confidenceSign.position.set(0, 8.9, 0.02);
  audiencePanel.add(confidenceSign);
  group.add(audiencePanel);

  // Wall monitor bank on the south wall
  const wallBank = createMonitorBank({ getFeedTexture });
  wallBank.group.position.set(0, 1.2, depth / 2 - 0.35);
  wallBank.group.rotation.y = Math.PI;
  wallBank.group.scale.setScalar(0.92);
  group.add(wallBank.group);
  monitors.push(...wallBank.monitors);

  // Clocks on the west wall
  const clocks = [];
  for (let i = 0; i < 2; i += 1) {
    const clockGroup = new THREE.Group();
    clockGroup.position.set(-width / 2 + 0.4, 5.6, -4 + i * 4.4);
    clockGroup.rotation.y = Math.PI / 2;
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(1.02, 32),
      new THREE.MeshBasicMaterial({ color: 0x0c1115, toneMapped: false }),
    );
    clockGroup.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.06, 6, 32), trimMat);
    clockGroup.add(rim);
    const handMat = new THREE.MeshBasicMaterial({ color: 0xe8e2d4, toneMapped: false });
    const hourHand = box(0.05, 0.52, 0.02, handMat, 0, 0.22, 0.03);
    const minuteHand = box(0.035, 0.78, 0.02, handMat, 0, 0.33, 0.035);
    const secondHand = box(0.02, 0.84, 0.02, new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false }), 0, 0.36, 0.04);
    clockGroup.add(hourHand, minuteHand, secondHand);
    group.add(clockGroup);
    clocks.push({ hourHand, minuteHand, secondHand });
  }

  // Tape rack and coffee corner
  const shelf = new THREE.Group();
  shelf.position.set(-width / 2 + 1.4, 0, -1.5);
  shelf.rotation.y = Math.PI / 2;
  shelf.add(box(5.4, 0.16, 0.7, trimMat, 0, 0.4, 0));
  for (let row = 0; row < 3; row += 1) {
    shelf.add(box(5.4, 0.12, 0.7, trimMat, 0, 1.3 + row * 1.1, 0));
    for (let i = 0; i < 11; i += 1) {
      shelf.add(box(0.4, 0.42, 0.5, mat(i % 3 === 0 ? 0x3a3630 : 0x24292d), -2.4 + i * 0.48, 0.7 + row * 1.1, 0));
    }
  }
  group.add(shelf);
  const coffeeTable = new THREE.Group();
  coffeeTable.position.set(-width / 2 + 2.4, 0, 6.2);
  coffeeTable.add(box(1.8, 0.9, 1.4, mat(0x242b30), 0, 0.45, 0));
  coffeeTable.add(box(0.7, 0.8, 0.55, mat(0x111619, { metalness: 0.4 }), 0, 1.3, 0));
  coffeeTable.add(box(0.3, 0.3, 0.3, mat(0xd8d2c0), 0.4, 1.05, 0.2));
  group.add(coffeeTable);
  const plantGroup = new THREE.Group();
  plantGroup.position.set(-width / 2 + 2.2, 0, -7.4);
  plantGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.4, 0.9, 12), mat(0x2a2f30)));
  for (let i = 0; i < 5; i += 1) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.9, 6), mat(0x1b3a2c, { roughness: 0.95 }));
    leaf.position.set(Math.cos(i * 1.3) * 0.3, 1.9, Math.sin(i * 1.3) * 0.3);
    leaf.rotation.z = Math.cos(i * 1.3) * 0.5;
    leaf.rotation.x = Math.sin(i * 1.3) * 0.4;
    plantGroup.add(leaf);
  }
  group.add(plantGroup);

  // ON AIR sign
  const onAirMat = new THREE.MeshBasicMaterial({
    map: signTexture(['ON AIR'], { width: 512, height: 160, fg: '#ff4d4d', border: '#7a1f1f', bg: '#140808' }),
    transparent: true,
    toneMapped: false,
  });
  const onAir = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.5), onAirMat);
  onAir.position.set(0, 8.15, -depth / 2 + 0.55);
  group.add(onAir);

  // Pendant lamps and practical lights
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb066, emissiveIntensity: 1.5 });
  const lampPositions = [[-9, 2.4], [-3, 0.6], [3.2, 2.2], [9, 4.2]];
  const pointLights = [];
  lampPositions.forEach(([x, z], index) => {
    const lamp = new THREE.Group();
    lamp.position.set(x, height - 0.9, z);
    lamp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), trimMat).translateY(0.6));
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.55, 16, 1, true), mat(0x2c3338, { side: THREE.DoubleSide }));
    shade.rotation.x = Math.PI;
    lamp.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lampMat);
    bulb.position.y = -0.28;
    lamp.add(bulb);
    group.add(lamp);
    if (index < 3) {
      const light = new THREE.PointLight(0xffb877, 26, 26, 2);
      light.position.set(x, height - 1.6, z);
      group.add(light);
      pointLights.push(light);
    }
  });

  // Soft interior fill so the room reads without flattening the practicals.
  const fillHemisphere = new THREE.HemisphereLight(0x9db4c8, 0x241a12, 0.5);
  group.add(fillHemisphere);
  const fillWarm = new THREE.DirectionalLight(0xffc98a, 0.42);
  fillWarm.position.set(-8, 9, 7);
  group.add(fillWarm);
  const fillCool = new THREE.DirectionalLight(0x7fa8c8, 0.22);
  fillCool.position.set(9, 7, -6);
  group.add(fillCool);

  // Everything interior lives on layer 1.
  group.traverse((object) => {
    object.layers.set(1);
  });

  const tileBase = new THREE.Color(0x1d2429);
  let feedRotation = 0;
  let lastFeedSwap = -999;
  let lastAudienceAt = -999;
  const confidenceCanvas = document.createElement('canvas');
  confidenceCanvas.width = 512;
  confidenceCanvas.height = 144;
  const confidenceCtx = confidenceCanvas.getContext('2d');
  const confidenceTexture = new THREE.CanvasTexture(confidenceCanvas);
  confidenceTexture.colorSpace = THREE.SRGBColorSpace;
  confidenceSign.material.map = confidenceTexture;
  confidenceSign.material.needsUpdate = true;

  function drawConfidence(score, onAirState) {
    const ctx = confidenceCtx;
    ctx.fillStyle = '#0b1114';
    ctx.fillRect(0, 0, 512, 144);
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, 500, 132);
    ctx.fillStyle = onAirState ? '#ff5d5d' : '#5d6a71';
    ctx.font = '700 22px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(onAirState ? 'ON AIR' : 'STANDBY', 24, 38);
    ctx.fillStyle = '#f2efe4';
    ctx.font = '700 74px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(`${Math.round(score)}`, 24, 112);
    ctx.fillStyle = '#8fa0a8';
    ctx.font = '600 20px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('AUDIENCE RESPONSE', 150, 78);
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(150, 92, 320 * clamp(score / 100), 10);
    confidenceTexture.needsUpdate = true;
  }

  function assignMonitors(sim, time) {
    if (time - lastFeedSwap < 6) return;
    lastFeedSwap = time;
    const feeds = sim
      .feedList(sim.t)
      .filter((feed) => feed.available)
      .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0));
    if (!feeds.length) return;
    feedRotation += 1;
    monitors.forEach((monitor, index) => {
      const feed = feeds[(index + feedRotation) % feeds.length];
      const texture = getFeedTexture(feed.id);
      if (!texture) return;
      monitor.feedId = feed.id;
      monitor.screen.material.map = texture;
      monitor.screen.material.color.setHex(0xffffff);
      monitor.screen.material.needsUpdate = true;
    });
  }

  function update({ sim, desk, time, dt }) {
    assignMonitors(sim, time);
    const audience = desk.audience.snapshot();
    for (const entry of audienceTiles) {
      const value = audience.gauges[entry.metric] ?? 0;
      const lit = value >= ((entry.segment + 1) / 8) * 100;
      const hot = lit ? 1 : 0.12;
      entry.tile.material.color.setHex(entry.color).multiplyScalar(0.18 + hot * 0.82);
      if (!lit) entry.tile.material.color.lerp(tileBase, 0.55);
    }
    if (time - lastAudienceAt > 0.6) {
      lastAudienceAt = time;
      drawConfidence(audience.confidence, desk.onAir);
    }

    const clockSeconds = SESSION.startClock + sim.t;
    const hours = (clockSeconds / 3600) % 12;
    const minutes = (clockSeconds / 60) % 60;
    const seconds = clockSeconds % 60;
    for (const clock of clocks) {
      clock.hourHand.rotation.z = -(hours / 12) * Math.PI * 2;
      clock.minuteHand.rotation.z = -(minutes / 60) * Math.PI * 2;
      clock.secondHand.rotation.z = -(seconds / 60) * Math.PI * 2;
    }

    // On-air sign pulse
    const active = desk.onAir;
    onAirMat.color.setHex(active ? 0xffffff : 0x4a3434);
    onAirMat.opacity = active ? 1 : 0.6;
    onAir.scale.setScalar(active ? 1 + Math.sin(time * 3) * 0.01 : 1);

    // Figures idle
    podStaff.forEach((figure, index) => {
      figure.position.y = Math.sin(time * 1.4 + index) * 0.012;
      const [armL, armR] = figure.userData.arms;
      armL.rotation.x = Math.sin(time * 5 + index) * 0.12;
      armR.rotation.x = Math.sin(time * 5.4 + index + 1) * 0.14;
    });
    switchOperator.position.y = Math.sin(time * 0.9) * 0.01;
    switchOperator.userData.arms[0].rotation.x = 0.2 + Math.sin(time * 3.4) * 0.25;
    producer.position.y = Math.sin(time * 1.1) * 0.01;
    walker.position.x = -2 + Math.sin(time * 0.22) * 2.4;
    walker.position.z = 7.6 + Math.cos(time * 0.17) * 0.8;
    walker.rotation.y = -Math.sin(time * 0.22) * 0.5;
    anchor.position.y = Math.sin(time * 0.8) * 0.008;
    anchor.userData.arms[0].rotation.x = Math.sin(time * 1.2) * 0.06;
    cameraOp.rotation.y = -0.6 + Math.sin(time * 0.2) * 0.04;

    // Switchboard illumination follows feed and reporter availability
    const feeds = sim.feedList(sim.t);
    const cityFeeds = feeds.filter((feed) => feed.kind === 'city');
    const reporterFeeds = feeds.filter((feed) => feed.kind === 'reporter');
    channelButtons.forEach((button, index) => {
      const feed = cityFeeds[index % cityFeeds.length];
      const live = feed?.subjectEventId ? 1 : 0.16;
      const warm = 0.2 + live * (0.7 + Math.sin(time * 2 + index) * 0.06);
      button.material.emissiveIntensity = warm;
      button.material.emissive.setHex(feed?.subjectEventId ? 0x5fd3c8 : 0xffb347);
    });
    reporterKeys.forEach((key, index) => {
      const feed = reporterFeeds[index];
      const activeAgent = feed?.available;
      key.material.emissiveIntensity = activeAgent ? 0.8 + Math.sin(time * 2.4 + index) * 0.25 : 0.12;
      key.material.emissive.setHex(activeAgent ? 0xff7b4a : 0x5a4a3a);
    });

    // Lamp flicker
    pointLights.forEach((light, index) => {
      light.intensity = 24 + Math.sin(time * 7 + index * 2) * 1.2 + Math.sin(time * 23 + index) * 0.5;
    });
  }

  return {
    group,
    monitors,
    update,
    setVisible(visible) {
      group.visible = visible;
    },
  };
}
