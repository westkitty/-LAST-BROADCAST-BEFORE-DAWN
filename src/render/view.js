/**
 * The three-dimensional stage.
 *
 * One WebGL renderer, one scene: the city and the newsroom interior. Modes
 * choose the camera - inside the newsroom, an orbit over the district, or a
 * full-frame live camera feed. The feed rig renders every available camera into
 * small cached targets for monitors, the wall and the broadcast canvas.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { createCity } from './city.js';
import { createNewsroom } from './newsroom.js';
import { FeedRig } from './feeds.js';
import { clamp, lerp } from '../core/util.js';

const cityTarget = new THREE.Vector3(20, 12, -30);
const liveTarget = new THREE.Vector3();

/**
 * Three fixed interior compositions. The anchor shot is the default; the floor
 * shot looks back across the whole newsroom from the window wall; the
 * switchboard shot frames the illuminated assignment desk.
 */
export const NEWSROOM_SHOTS = Object.freeze([
  {
    id: 'anchor',
    label: 'ANCHOR',
    theta: 0.02,
    phi: 0.13,
    radius: 9.4,
    fov: 56,
    target: new THREE.Vector3(0, 55.2, 467),
  },
  {
    id: 'floor',
    label: 'FLOOR',
    theta: Math.PI,
    phi: 0.17,
    radius: 8.2,
    fov: 68,
    target: new THREE.Vector3(0, 55.0, 469.5),
  },
  {
    id: 'switchboard',
    label: 'SWITCHBOARD',
    theta: 0.26,
    phi: 0.18,
    radius: 5.2,
    fov: 62,
    target: new THREE.Vector3(-11.4, 54.2, 473.4),
  },
]);

const ORBIT_DEFAULTS = {
  newsroom: {
    theta: NEWSROOM_SHOTS[0].theta,
    phi: NEWSROOM_SHOTS[0].phi,
    radius: NEWSROOM_SHOTS[0].radius,
    fov: NEWSROOM_SHOTS[0].fov,
    target: NEWSROOM_SHOTS[0].target.clone(),
  },
  city: { theta: 0.28, phi: 0.86, radius: 760, fov: 42, target: cityTarget },
};

export class CityView {
  constructor({ canvas, sim, desk }) {
    this.canvas = canvas;
    this.sim = sim;
    this.desk = desk;
    this.time = 0;
    this.mode = 'newsroom';
    this.focusFeed = null;
    this.selectedVenueId = null;
    this.lastPose = new Map();
    this.pickHandler = null;
    this.newsroomShot = 0;
    this.cutRequested = true;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.pixelRatio = this.basePixelRatio;
    this.frameAverage = 1 / 60;
    this.qualityTimer = 0;
    this.quality = 'HIGH';
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.autoClear = true;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x071018, 0.00082);

    // Cameras
    this.cityCamera = new THREE.PerspectiveCamera(42, 1, 0.5, 4200);
    this.cityCamera.layers.set(0);
    this.newsroomCamera = new THREE.PerspectiveCamera(NEWSROOM_SHOTS[0].fov, 1, 0.12, 4200);
    this.newsroomCamera.layers.enable(0);
    this.newsroomCamera.layers.enable(1);
    this.liveCamera = new THREE.PerspectiveCamera(52, 1, 0.3, 3000);
    this.liveCamera.layers.set(0);

    // Lights
    this.hemisphere = new THREE.HemisphereLight(0x40567a, 0x070a0d, 0.55);
    this.scene.add(this.hemisphere);
    this.moon = new THREE.DirectionalLight(0x9fb6dc, 0.6);
    this.moon.position.set(-320, 460, -280);
    this.scene.add(this.moon);
    const fill = new THREE.DirectionalLight(0x2c4058, 0.35);
    fill.position.set(340, 160, 320);
    this.scene.add(fill);
    this.arenaLight = new THREE.PointLight(0xc8f2d8, 0.4, 320, 1.6);
    this.arenaLight.position.set(-170, 46, -80);
    this.scene.add(this.arenaLight);
    this.fireLight = new THREE.PointLight(0xff7d3a, 0, 210, 1.7);
    this.fireLight.position.set(-330, 22, -120);
    this.scene.add(this.fireLight);
    this.plazaLight = new THREE.PointLight(0xffc46b, 0.5, 240, 1.7);
    this.plazaLight.position.set(30, 24, 20);
    this.scene.add(this.plazaLight);

    this.city = createCity({ sim });
    this.scene.add(this.city.group);

    this.feedRig = new FeedRig({ renderer: this.renderer, scene: this.scene, sim });
    this.newsroom = createNewsroom({
      getFeedTexture: (feedId) => this.feedRig.texture(feedId),
    });
    this.scene.add(this.newsroom.group);

    sim.attachFrameProvider((feedId) => this.feedRig.requestCapture(feedId));

    this.orbit = {
      newsroom: { ...ORBIT_DEFAULTS.newsroom, target: ORBIT_DEFAULTS.newsroom.target.clone() },
      city: { ...ORBIT_DEFAULTS.city, target: ORBIT_DEFAULTS.city.target.clone() },
    };
    this.desiredTarget = this.orbit.city.target.clone();
    this.feedPose = null;

    // Seat both orbit cameras immediately so frame one is already composed.
    const news = this.orbit.newsroom;
    this.newsroomCamera.position.set(
      news.target.x + Math.sin(news.theta) * Math.cos(news.phi) * news.radius,
      news.target.y + Math.sin(news.phi) * news.radius,
      news.target.z + Math.cos(news.theta) * Math.cos(news.phi) * news.radius,
    );
    this.newsroomCamera.lookAt(news.target);
    const city = this.orbit.city;
    this.cityCamera.position.set(
      city.target.x + Math.sin(city.theta) * Math.cos(city.phi) * city.radius,
      city.target.y + Math.sin(city.phi) * city.radius,
      city.target.z + Math.cos(city.theta) * Math.cos(city.phi) * city.radius,
    );
    this.cityCamera.lookAt(city.target);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.drag = { active: false, moved: 0, x: 0, y: 0 };

    this.bindInput();
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);

    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.contextLost = true;
      if (this.onContextLost) this.onContextLost();
    });
  }

  bindInput() {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', (event) => {
      this.drag.active = true;
      this.drag.moved = 0;
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.drag.active) return;
      const dx = event.clientX - this.drag.x;
      const dy = event.clientY - this.drag.y;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
      const orbit = this.orbit[this.mode === 'city' ? 'city' : 'newsroom'];
      const sensitivity = this.mode === 'city' ? 0.005 : 0.0026;
      orbit.theta -= dx * sensitivity;
      orbit.phi = clamp(orbit.phi - dy * sensitivity * 0.7, this.mode === 'city' ? 0.2 : 0.02, this.mode === 'city' ? 1.32 : 0.5);
      if (this.mode === 'city') {
        orbit.theta = clamp(orbit.theta, -2.4, 2.4);
      } else {
        const base = NEWSROOM_SHOTS[this.newsroomShot]?.theta ?? 0;
        orbit.theta = clamp(orbit.theta, base - 0.62, base + 0.62);
      }
    });
    const endDrag = (event) => {
      if (!this.drag.active) return;
      this.drag.active = false;
      if (this.drag.moved < 6 && this.mode === 'city') {
        const venueId = this.pick(event.clientX, event.clientY);
        if (venueId && this.pickHandler) this.pickHandler(venueId);
      }
      if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const orbit = this.orbit[this.mode === 'city' ? 'city' : 'newsroom'];
      const factor = Math.exp(event.deltaY * 0.0012);
      orbit.radius = clamp(orbit.radius * factor, this.mode === 'city' ? 220 : 4.2, this.mode === 'city' ? 1600 : 11.5);
    }, { passive: false });
  }

  applyPixelRatio(ratio) {
    this.pixelRatio = clamp(ratio, 0.7, this.basePixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.quality = this.pixelRatio >= this.basePixelRatio - 0.01
      ? 'HIGH'
      : this.pixelRatio >= 0.9
        ? 'BALANCED'
        : 'LOW';
  }

  adaptQuality(dt) {
    this.frameAverage = lerp(this.frameAverage, dt, 0.05);
    this.qualityTimer += dt;
    if (this.qualityTimer < 1.5) return;
    this.qualityTimer = 0;
    if (this.frameAverage > 0.028 && this.pixelRatio > 0.7) {
      this.applyPixelRatio(this.pixelRatio - 0.15);
    } else if (this.frameAverage < 0.019 && this.pixelRatio < this.basePixelRatio) {
      this.applyPixelRatio(this.pixelRatio + 0.1);
    }
  }

  resize() {
    const parent = this.canvas.parentElement ?? this.canvas;
    const width = Math.max(1, parent.clientWidth);
    const height = Math.max(1, parent.clientHeight);
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    this.cityCamera.aspect = aspect;
    this.cityCamera.updateProjectionMatrix();
    this.newsroomCamera.aspect = aspect;
    this.newsroomCamera.updateProjectionMatrix();
    this.liveCamera.aspect = aspect;
    this.liveCamera.updateProjectionMatrix();
  }

  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.cityCamera);
    const hits = this.raycaster.intersectObjects(this.city.pickables, false);
    return hits[0]?.object.userData.venueId ?? null;
  }

  placeOrbitCamera(camera, orbit, dt, breathing = 0, snap = false) {
    const theta = orbit.theta;
    const phi = orbit.phi;
    const radius = orbit.radius;
    const x = orbit.target.x + Math.sin(theta) * Math.cos(phi) * radius;
    const y = orbit.target.y + Math.sin(phi) * radius + (breathing ? Math.sin(this.time * 0.4) * breathing : 0);
    const z = orbit.target.z + Math.cos(theta) * Math.cos(phi) * radius;
    if (snap) camera.position.set(x, y, z);
    else camera.position.lerp(liveTarget.set(x, y, z), 1 - Math.exp(-dt * 8));
    camera.lookAt(orbit.target);
    if (orbit.fov && Math.abs(camera.fov - orbit.fov) > 0.01) {
      camera.fov = snap ? orbit.fov : lerp(camera.fov, orbit.fov, clamp(dt * 6, 0, 1));
      camera.updateProjectionMatrix();
    }
  }

  setNewsroomShot(index) {
    const shot = NEWSROOM_SHOTS[((index % NEWSROOM_SHOTS.length) + NEWSROOM_SHOTS.length) % NEWSROOM_SHOTS.length];
    this.newsroomShot = NEWSROOM_SHOTS.indexOf(shot);
    const orbit = this.orbit.newsroom;
    orbit.theta = shot.theta;
    orbit.phi = shot.phi;
    orbit.radius = shot.radius;
    orbit.fov = shot.fov;
    orbit.target.copy(shot.target);
    this.cutRequested = true;
    return shot;
  }

  cycleNewsroomShot() {
    return this.setNewsroomShot(this.newsroomShot + 1);
  }

  get newsroomShotLabel() {
    return NEWSROOM_SHOTS[this.newsroomShot]?.label ?? 'ANCHOR';
  }

  get liveFeedState() {
    return this.sim.feedById(this.focusFeed ?? '') ?? null;
  }

  updateLiveCamera(dt) {
    const feed = this.liveFeedState;
    if (!feed) return;
    const pose = feed.pose;
    if (feed.available) this.lastPose.set(feed.id, pose);
    const activePose = feed.available ? pose : this.lastPose.get(feed.id) ?? pose;
    if (!activePose) return;
    const handheld = activePose.handheld ? 1 : 0.25;
    const t = this.time;
    this.liveCamera.position.set(
      activePose.position[0] + Math.sin(t * 1.4) * 0.35 * handheld,
      activePose.position[1] + Math.cos(t * 1.1) * 0.25 * handheld,
      activePose.position[2] + Math.sin(t * 0.7) * 0.3 * handheld,
    );
    this.liveCamera.fov = lerp(this.liveCamera.fov, activePose.fov, clamp(dt * 4, 0, 1));
    this.liveCamera.updateProjectionMatrix();
    this.liveCamera.lookAt(activePose.target[0], activePose.target[1], activePose.target[2]);
    this.liveCamera.rotation.z += Math.sin(t * 0.8) * 0.01 * handheld;
  }

  update(dt, { mode = 'newsroom', focusFeed = null, selectedVenueId = null } = {}) {
    this.mode = mode;
    this.focusFeed = focusFeed;
    this.selectedVenueId = selectedVenueId;
    this.time += dt;
    if (this.contextLost) return;
    this.adaptQuality(dt);
    const sim = this.sim;
    const progress = clamp(sim.t / sim.duration);

    this.city.update(sim, dt, this.time, progress);
    this.newsroom.update({ sim, desk: this.desk, time: this.time, dt });

    const arena = sim.venueActivity('arena');
    const foundry = sim.venueActivity('foundry');
    const plaza = sim.venueActivity('plaza');
    this.arenaLight.intensity = 0.35 + arena.flare * 5;
    this.fireLight.intensity = foundry.smoke * 9;
    this.plazaLight.intensity = 0.4 + plaza.lights * 4;
    this.moon.intensity = lerp(0.6, 0.35, progress);
    this.hemisphere.intensity = lerp(0.55, 0.8, progress);

    this.city.setLabelsVisible(mode === 'city');
    this.city.setSelectedVenue(selectedVenueId);
    for (const marker of this.city.markers.values()) {
      marker.visible = Boolean(marker.userData.cityActive) && mode === 'city';
    }

    const currentItem = this.desk.compositor.current;
    const onAirFeed = currentItem?.kind === 'live' ? currentItem.feedId : null;
    this.feedRig.update(dt, {
      priorityFeed: mode === 'feed' ? focusFeed : onAirFeed,
      mode,
      quality: this.quality,
    });

    const visible = mode !== 'wall' && mode !== 'air';
    if (this.canvasVisible !== visible) {
      this.canvasVisible = visible;
      this.canvas.style.opacity = visible ? '1' : '0';
    }
    if (!visible) return;

    if (mode === 'feed' && this.liveFeedState) {
      this.updateLiveCamera(dt);
      this.renderer.setRenderTarget(null);
      this.renderer.setViewport(0, 0, this.width, this.height);
      this.renderer.render(this.scene, this.liveCamera);
    } else if (mode === 'city' || mode === 'feed') {
      this.placeOrbitCamera(this.cityCamera, this.orbit.city, dt);
      this.renderer.setRenderTarget(null);
      this.renderer.setViewport(0, 0, this.width, this.height);
      this.renderer.render(this.scene, this.cityCamera);
    } else {
      this.placeOrbitCamera(this.newsroomCamera, this.orbit.newsroom, dt, 0.02, this.cutRequested);
      this.cutRequested = false;
      this.renderer.setRenderTarget(null);
      this.renderer.setViewport(0, 0, this.width, this.height);
      this.renderer.render(this.scene, this.newsroomCamera);
    }
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.feedRig.dispose();
    const materials = new Set();
    this.scene.traverse((object) => {
      object.geometry?.dispose?.();
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) if (material) materials.add(material);
    });
    for (const material of materials) {
      for (const key of Object.keys(material)) {
        const value = material[key];
        if (value?.isTexture) value.dispose();
      }
      material.dispose?.();
    }
    this.renderer.dispose();
    this.contextLost = true;
  }

  resetOrbit() {
    this.newsroomShot = 0;
    this.orbit.newsroom.theta = ORBIT_DEFAULTS.newsroom.theta;
    this.orbit.newsroom.phi = ORBIT_DEFAULTS.newsroom.phi;
    this.orbit.newsroom.radius = ORBIT_DEFAULTS.newsroom.radius;
    this.orbit.newsroom.fov = ORBIT_DEFAULTS.newsroom.fov;
    this.orbit.newsroom.target.copy(ORBIT_DEFAULTS.newsroom.target);
    this.cutRequested = true;
    this.orbit.city.theta = ORBIT_DEFAULTS.city.theta;
    this.orbit.city.phi = ORBIT_DEFAULTS.city.phi;
    this.orbit.city.radius = ORBIT_DEFAULTS.city.radius;
    this.orbit.city.target.copy(ORBIT_DEFAULTS.city.target);
  }

  setSelectedVenue(venueId) {
    this.selectedVenueId = venueId;
    this.city.setSelectedVenue(venueId);
  }

  previewCanvas(feedId, minInterval = 0.9) {
    return this.feedRig.preview(feedId, minInterval);
  }

  studioCanvas() {
    return this.feedRig.studioCanvas;
  }
}
