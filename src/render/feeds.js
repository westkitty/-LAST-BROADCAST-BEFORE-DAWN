/**
 * Cached camera feeds.
 *
 * Every available camera has a small render target. Feeds are rendered on a
 * rotation, at a low frame rate, and the last frame is kept: a cached feed.
 * Small 2D copies can be pulled out of the GPU for the wall, the broadcast
 * canvas and the clip recorder.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { NEWSROOM } from '../sim/world.js';

const FEED_WIDTH = 320;
const FEED_HEIGHT = 180;
const STUDIO_WIDTH = 640;
const STUDIO_HEIGHT = 360;

function hashId(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

export class FeedRig {
  constructor({ renderer, scene, sim }) {
    this.renderer = renderer;
    this.scene = scene;
    this.sim = sim;
    this.entries = new Map();
    this.order = [];
    this.rotation = 0;
    this.lastStudio = -1;
    this.time = 0;
    this.wallRequests = 0;
    this.renderCount = 0;
    this.readbacks = 0;
    this.readCredits = 0;
    this.readRate = 12;
    this.maxReadCredits = 2;
    this.lastRotation = -1;
    this.captureQueue = [];
    this.captureBudget = 0;
    this.captureInterval = 0.2;

    this.studioCamera = new THREE.PerspectiveCamera(44, STUDIO_WIDTH / STUDIO_HEIGHT, 0.2, 2600);
    const studio = NEWSROOM.studioCamera;
    this.studioCamera.position.set(
      NEWSROOM.x + studio.position[0],
      NEWSROOM.y + studio.position[1],
      NEWSROOM.z + studio.position[2],
    );
    this.studioCamera.lookAt(
      NEWSROOM.x + studio.target[0],
      NEWSROOM.y + studio.target[1],
      NEWSROOM.z + studio.target[2],
    );
    this.studioCamera.layers.enable(0);
    this.studioCamera.layers.enable(1);
    this.studioTarget = new THREE.WebGLRenderTarget(STUDIO_WIDTH, STUDIO_HEIGHT, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      colorSpace: THREE.SRGBColorSpace,
    });
    this.studioBuffer = new Uint8Array(STUDIO_WIDTH * STUDIO_HEIGHT * 4);
    this.studioFlip = new Uint8ClampedArray(STUDIO_WIDTH * STUDIO_HEIGHT * 4);
    this.studioCanvas = document.createElement('canvas');
    this.studioCanvas.width = STUDIO_WIDTH;
    this.studioCanvas.height = STUDIO_HEIGHT;
    this.studioCtx = this.studioCanvas.getContext('2d');
    this.studioImage = this.studioCtx.createImageData(STUDIO_WIDTH, STUDIO_HEIGHT);
    this.lastStudioRead = -1;
  }

  ensure(feedId) {
    if (this.entries.has(feedId)) return this.entries.get(feedId);
    const feed = this.sim.feedById(feedId);
    if (!feed) return null;
    const camera = new THREE.PerspectiveCamera(feed.pose.fov, FEED_WIDTH / FEED_HEIGHT, 0.35, 2400);
    camera.layers.set(0);
    camera.position.set(...feed.pose.position);
    camera.lookAt(new THREE.Vector3(...feed.pose.target));
    const target = new THREE.WebGLRenderTarget(FEED_WIDTH, FEED_HEIGHT, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      colorSpace: THREE.SRGBColorSpace,
    });
    const canvas = document.createElement('canvas');
    canvas.width = FEED_WIDTH;
    canvas.height = FEED_HEIGHT;
    const ctx = canvas.getContext('2d');
    const entry = {
      feedId,
      camera,
      target,
      buffer: new Uint8Array(FEED_WIDTH * FEED_HEIGHT * 4),
      flip: new Uint8ClampedArray(FEED_WIDTH * FEED_HEIGHT * 4),
      canvas,
      ctx,
      image: ctx.createImageData(FEED_WIDTH, FEED_HEIGHT),
      lastRendered: -1,
      lastPreview: -1,
      drift: hashId(feedId),
    };
    this.entries.set(feedId, entry);
    return entry;
  }

  texture(feedId) {
    return this.ensure(feedId)?.target.texture ?? null;
  }

  poseFor(feedId) {
    return this.sim.feedById(feedId)?.pose ?? null;
  }

  applyPose(entry, time, feed) {
    const pose = feed?.pose ?? this.poseFor(entry.feedId);
    if (!pose) return;
    const drift = pose.handheld ? 1 : 0.18;
    const seed = entry.drift;
    const shake = Math.sin(time * 1.7 + seed) * 0.12 * drift + Math.sin(time * 0.53 + seed * 2) * 0.22 * drift;
    const shake2 = Math.cos(time * 1.21 + seed) * 0.1 * drift;
    entry.camera.position.set(
      pose.position[0] + shake,
      pose.position[1] + shake2,
      pose.position[2] + Math.sin(time * 0.31 + seed) * 0.4 * drift,
    );
    entry.camera.fov = pose.fov;
    entry.camera.updateProjectionMatrix();
    entry.camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
    entry.camera.rotation.z += Math.sin(time * 0.9 + seed) * 0.012 * drift;
  }

  renderFeed(feedId) {
    const entry = this.ensure(feedId);
    if (!entry) return null;
    const feed = this.sim.feedById(feedId);
    if (!feed?.available) return entry;
    this.applyPose(entry, this.time, feed);
    this.renderer.setRenderTarget(entry.target);
    this.renderer.setViewport(0, 0, FEED_WIDTH, FEED_HEIGHT);
    this.renderer.clear();
    this.renderer.render(this.scene, entry.camera);
    this.renderer.setRenderTarget(null);
    entry.lastRendered = this.time;
    this.renderCount += 1;
    return entry;
  }

  readPreview(entry) {
    if (!entry) return null;
    if (!this.takeReadCredit(1)) return entry.canvas;
    this.renderer.readRenderTargetPixels(entry.target, 0, 0, FEED_WIDTH, FEED_HEIGHT, entry.buffer);
    const rowLength = FEED_WIDTH * 4;
    for (let row = 0; row < FEED_HEIGHT; row += 1) {
      const sourceRow = (FEED_HEIGHT - 1 - row) * rowLength;
      entry.flip.set(entry.buffer.subarray(sourceRow, sourceRow + rowLength), row * rowLength);
    }
    entry.image.data.set(entry.flip);
    entry.ctx.putImageData(entry.image, 0, 0);
    entry.lastPreview = this.time;
    return entry.canvas;
  }

  /** Ensure a preview no older than minInterval, then return its canvas. */
  preview(feedId, minInterval = 0.9) {
    const entry = this.ensure(feedId);
    if (!entry) return null;
    const feed = this.sim.feedById(feedId);
    if (!feed?.available) return entry.lastPreview >= 0 ? entry.canvas : null;
    if (this.time - entry.lastPreview >= minInterval && this.hasReadCredit(1)) {
      this.renderFeed(feedId);
      this.readPreview(entry);
    }
    return entry.lastPreview >= 0 ? entry.canvas : null;
  }

  /**
   * Queue a JPEG capture for the next available render tick. The returned slot
   * is filled in place, so the clip recorder can store its frame immediately
   * without stalling the simulation on a synchronous toDataURL.
   */
  requestCapture(feedId) {
    const entry = this.ensure(feedId);
    if (!entry) return null;
    const feed = this.sim.feedById(feedId);
    if (!feed?.available) return null;
    if (this.captureQueue.length >= 8) {
      const dropped = this.captureQueue.shift();
      dropped.slot.resolve?.(null);
    }
    const slot = { feedId, image: null, resolve: null };
    this.captureQueue.push({ feedId, slot });
    return slot;
  }

  pumpCaptures(dt) {
    this.captureBudget = Math.min(this.captureInterval, this.captureBudget + dt);
    while (this.captureQueue.length && this.captureBudget >= this.captureInterval) {
      if (!this.hasReadCredit(1)) break;
      this.captureBudget -= this.captureInterval;
      const job = this.captureQueue.shift();
      const entry = this.entries.get(job.feedId);
      const feed = this.sim.feedById(job.feedId);
      if (!entry || !feed?.available) {
        job.slot.resolve?.(null);
        continue;
      }
      if (this.time - entry.lastPreview > 0.5) {
        this.renderFeed(job.feedId);
        this.readPreview(entry);
      }
      let url = null;
      try {
        url = entry.canvas.toDataURL('image/jpeg', 0.52);
      } catch {
        url = null;
      }
      job.slot.image = url;
      job.slot.resolve?.(url);
    }
  }

  renderStudio() {
    this.renderer.setRenderTarget(this.studioTarget);
    this.renderer.setViewport(0, 0, STUDIO_WIDTH, STUDIO_HEIGHT);
    this.renderer.clear();
    this.renderer.render(this.scene, this.studioCamera);
    this.renderer.setRenderTarget(null);
    this.lastStudio = this.time;
    this.renderCount += 1;
  }

  hasReadCredit(cost = 1) {
    return this.readCredits >= cost;
  }

  takeReadCredit(cost = 1) {
    if (!this.hasReadCredit(cost)) return false;
    this.readCredits -= cost;
    this.readbacks += 1;
    return true;
  }

  readStudio() {
    if (!this.takeReadCredit(2)) return this.studioCanvas;
    this.renderer.readRenderTargetPixels(this.studioTarget, 0, 0, STUDIO_WIDTH, STUDIO_HEIGHT, this.studioBuffer);
    const rowLength = STUDIO_WIDTH * 4;
    for (let row = 0; row < STUDIO_HEIGHT; row += 1) {
      const sourceRow = (STUDIO_HEIGHT - 1 - row) * rowLength;
      this.studioFlip.set(this.studioBuffer.subarray(sourceRow, sourceRow + rowLength), row * rowLength);
    }
    this.studioImage.data.set(this.studioFlip);
    this.studioCtx.putImageData(this.studioImage, 0, 0);
    this.lastStudioRead = this.time;
    return this.studioCanvas;
  }

  update(dt, { priorityFeed = null, mode = 'newsroom', quality = 'HIGH' } = {}) {
    this.time += dt;
    const low = quality === 'LOW';
    this.readRate = low ? 8 : 12;
    this.readCredits = Math.min(this.maxReadCredits, this.readCredits + dt * this.readRate);
    const feeds = this.sim.feedList(this.sim.t);
    const available = feeds.filter((feed) => feed.available);
    this.order = available
      .slice()
      .sort((a, b) => {
        const priority = (feed) => (feed.subjectEventId ? 20 : 0) + (feed.importance ?? 0) * 10 + (feed.kind === 'reporter' ? 6 : 0);
        return priority(b) - priority(a);
      })
      .map((feed) => feed.id);

    // Priority and wall previews come first; the larger studio readback gets
    // whatever budget is left. Readbacks are rationed because each one stalls
    // the GPU pipeline, and none of these surfaces need 30 fresh frames a second.
    this.pumpCaptures(dt);

    if (priorityFeed) {
      const entry = this.ensure(priorityFeed);
      const feed = this.sim.feedById(priorityFeed);
      if (entry && feed?.available && this.time - entry.lastRendered > 0.12) {
        this.renderFeed(priorityFeed);
        if (this.time - entry.lastPreview > 0.14) this.readPreview(entry);
      }
    }

    // The studio camera only feeds the on-air canvas; keep it warm while the
    // compositor is visible and cheap to maintain when it is not.
    const studioInterval = mode === 'air' ? (low ? 0.18 : 0.12) : (low ? 0.9 : 0.6);
    if (this.time - this.lastStudio > studioInterval) {
      this.renderStudio();
      if (this.time - this.lastStudioRead > studioInterval + 0.03) this.readStudio();
    }

    // Background rotation feeds the newsroom monitors. While the wall or the
    // on-air view is open, those surfaces request their own frames on demand,
    // so the background renderer stays out of the way.
    const background = mode !== 'wall' && mode !== 'air';
    if (background && this.order.length && this.time - this.lastRotation > (low ? 0.4 : 0.24)) {
      this.lastRotation = this.time;
      const feedId = this.order[this.rotation % this.order.length];
      this.rotation += 1;
      const entry = this.ensure(feedId);
      if (entry && this.time - entry.lastRendered > 0.2) this.renderFeed(feedId);
    }
  }

  dispose() {
    for (const entry of this.entries.values()) {
      entry.target.dispose();
      entry.canvas.width = 0;
      entry.canvas.height = 0;
    }
    this.entries.clear();
    this.order.length = 0;
    for (const job of this.captureQueue) job.slot.resolve?.(null);
    this.captureQueue.length = 0;
    this.studioTarget.dispose();
    this.studioCanvas.width = 0;
    this.studioCanvas.height = 0;
  }

  snapshot() {
    return {
      feeds: this.entries.size,
      renders: this.renderCount,
      studioAge: this.time - this.lastStudio,
      readbacks: this.readbacks,
    };
  }
}

export const FEED_RESOLUTION = { width: FEED_WIDTH, height: FEED_HEIGHT };
export const STUDIO_RESOLUTION = { width: STUDIO_WIDTH, height: STUDIO_HEIGHT };
