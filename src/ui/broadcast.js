/**
 * The on-air picture.
 *
 * A 2D broadcast compositor: a base source layer (live camera, studio camera
 * or recorded package frames), a lower third, a scrolling ticker and a station
 * bug, plus a cut transition. It draws exactly what the desk has put to air.
 */
import { clamp } from '../core/util.js';
import { TRANSITION_SECONDS } from '../desk/compositor.js';


const W = 960;
const H = 540;
const AMBER = '#f5b34a';
const RED = '#e8433f';
const PAPER = '#f4f1e6';
const INK = '#080d10';

export class BroadcastView {
  constructor({ canvas, sim, desk, view }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sim = sim;
    this.desk = desk;
    this.view = view;
    this.images = new Map();
    this.imageBytes = 0;
    this.gradients = new Map();
    this.gradeCanvas = null;
    this.bugCanvas = null;
    this.tickerText = '';
    this.tickerWidth = 0;
    this.tickerOffset = 0;
    this.wipe = 0;
    this.lastItemId = null;
    this.lastRenderAt = 0;
    this.frames = 0;
  }

  imageFor(dataUrl) {
    if (!dataUrl) return null;
    let image = this.images.get(dataUrl);
    if (!image) {
      image = new Image();
      image.src = dataUrl;
      this.images.set(dataUrl, image);
      this.imageBytes += dataUrl.length;
      // Data URLs are heavy strings; cap both the count and the approximate
      // decoded byte budget rather than trusting the clip rack to stay small.
      while (this.images.size > 40 || this.imageBytes > 6_000_000) {
        const oldest = this.images.keys().next().value;
        if (oldest === undefined) break;
        this.images.delete(oldest);
        this.imageBytes -= oldest.length;
      }
    }
    return image.complete && image.naturalWidth ? image : null;
  }

  dispose() {
    this.images.clear();
    this.imageBytes = 0;
    this.gradients.clear();
    this.gradeCanvas = null;
    this.bugCanvas = null;
    this.tickerText = '';
  }

  drawCover(source, alpha = 1, offsetX = 0) {
    const ctx = this.ctx;
    const sw = source.width ?? 16;
    const sh = source.height ?? 9;
    const scale = Math.max(W / sw, H / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(source, (W - dw) / 2 + offsetX, (H - dh) / 2, dw, dh);
    ctx.restore();
  }

  gradientCanvas(tint) {
    let canvas = this.gradients.get(tint);
    if (canvas) return canvas;
    canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, '#05080b');
    gradient.addColorStop(0.55, tint);
    gradient.addColorStop(1, '#05080b');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    // faint skyline silhouette
    ctx.fillStyle = 'rgba(8,14,18,0.9)';
    for (let i = 0; i < 26; i += 1) {
      const width = 22 + ((i * 37) % 38);
      const height = 30 + ((i * 73) % 120);
      ctx.fillRect(i * 38 - 10, H - 90 - height, width, height + 90);
    }
    this.gradients.set(tint, canvas);
    if (this.gradients.size > 8) {
      const oldest = this.gradients.keys().next().value;
      this.gradients.delete(oldest);
    }
    return canvas;
  }

  drawGradientBase(tint = '#0a1218') {
    this.ctx.drawImage(this.gradientCanvas(tint), 0, 0);
  }

  drawSlate(title, subtitle) {
    const ctx = this.ctx;
    this.drawGradientBase('#0a1a22');
    ctx.save();
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.fillStyle = AMBER;
    ctx.font = '700 26px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('KBX 9', 64, 84);
    ctx.fillStyle = PAPER;
    ctx.font = '700 68px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(title, 64, 226);
    ctx.fillStyle = '#9fb0b8';
    ctx.font = '600 24px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(subtitle, 64, 270);
    ctx.fillStyle = AMBER;
    ctx.font = '700 30px ui-monospace, monospace';
    ctx.fillText(this.sim.clockLabel, 64, H - 90);
    ctx.fillStyle = '#56656d';
    ctx.font = '600 18px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('CALDER BAY · MERIDIAN QUAY · NIGHT DESK', 64, H - 58);
    ctx.restore();
  }

  drawStudioFallback() {
    this.drawGradientBase('#132028');
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(255,190,120,0.10)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1b2a31';
    ctx.beginPath();
    ctx.ellipse(W * 0.52, H * 0.95, 300, 90, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#27383f';
    ctx.fillRect(W * 0.5 - 120, H * 0.55, 240, 120);
    ctx.fillStyle = '#3a4a50';
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.52, 42, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPackage(item) {
    const ctx = this.ctx;
    const pkg = item.package;
    const clips = (pkg?.clips ?? [])
      .map((meta) => this.sim.recorder.byId(meta.id))
      .filter(Boolean);
    const duration = item.limit || pkg?.duration || 20;
    if (!clips.length) {
      this.drawGradientBase('#101a1f');
      ctx.fillStyle = PAPER;
      ctx.font = '700 46px "Arial Narrow", Arial, sans-serif';
      ctx.fillText('RECORDED MATERIAL UNAVAILABLE', 64, H / 2);
      return;
    }
    const per = duration / clips.length;
    const index = clamp(Math.floor(item.seconds / per), 0, clips.length - 1);
    const clip = clips[index];
    const local = clamp((item.seconds - index * per) / per);
    const frames = clip.frames.filter((frame) => frame.image);
    const image = frames.length
      ? this.imageFor(frames[Math.min(frames.length - 1, Math.floor(local * frames.length))].image)
      : null;
    if (image) {
      this.drawCover(image);
    } else {
      this.drawGradientBase('#10222a');
      ctx.save();
      ctx.fillStyle = 'rgba(6,10,13,0.55)';
      ctx.fillRect(0, H * 0.35, W, H * 0.3);
      ctx.fillStyle = PAPER;
      ctx.font = '700 54px "Arial Narrow", Arial, sans-serif';
      ctx.fillText(clip.placeName?.toUpperCase() ?? 'MERIDIAN QUAY', 64, H * 0.52);
      ctx.fillStyle = '#9fb0b8';
      ctx.font = '600 24px "Arial Narrow", Arial, sans-serif';
      ctx.fillText(clip.caption, 64, H * 0.59);
      ctx.restore();
      // camera aperture marks for a recorded feel
      ctx.strokeStyle = 'rgba(244,241,230,0.2)';
      ctx.lineWidth = 2;
      ctx.strokeRect(40, 40, W - 80, H - 80);
    }
    // recorded slate
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,13,0.72)';
    ctx.fillRect(W - 292, 34, 250, 66);
    ctx.fillStyle = RED;
    ctx.font = '700 24px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('RECORDED', W - 272, 62);
    ctx.fillStyle = '#c9d3d6';
    ctx.font = '600 18px ui-monospace, monospace';
    ctx.fillText(`${clip.clockLabel} · CLIP ${index + 1}/${clips.length}`, W - 272, 86);
    ctx.restore();
  }

  drawCorrection(item) {
    const ctx = this.ctx;
    ctx.fillStyle = '#0a0e11';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(245,179,74,0.12)';
    ctx.fillRect(0, 0, W, 150);
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 40, W - 80, H - 80);
    ctx.fillStyle = AMBER;
    ctx.font = '700 30px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('ON-AIR CORRECTION', 80, 110);
    ctx.fillStyle = PAPER;
    ctx.font = '600 36px "Arial Narrow", Arial, sans-serif';
    this.wrapText(item.subtitle ?? 'We are withdrawing a claim made earlier in this broadcast.', 80, 220, W - 160, 46);
    ctx.fillStyle = '#7d8b92';
    ctx.font = '600 20px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('KBX 9 · accuracy first', 80, H - 80);
  }

  wrapText(text, x, y, maxWidth, lineHeight) {
    const ctx = this.ctx;
    const words = String(text).split(' ');
    let line = '';
    let cursor = y;
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth) {
        ctx.fillText(line, x, cursor);
        cursor += lineHeight;
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) ctx.fillText(line, x, cursor);
  }

  lowerThirdFor(state) {
    const sim = this.sim;
    const item = this.desk.compositor.current;
    if (!state.onAir) {
      return { line1: 'KBX 9 NIGHT DESK', line2: 'Meridian Quay, Calder Bay', tag: 'OFF AIR', fact: null };
    }
    if (!item) {
      return { line1: 'Standby', line2: 'KBX 9 Newsdesk', tag: 'STANDBY', fact: null };
    }
    if (item.kind === 'live') {
      const feed = sim.feedById(item.feedId);
      const event = item.eventId ? sim.eventById(item.eventId) : null;
      const claim = item.claimIds?.[0] ? sim.claimById(item.claimIds[0]) : null;
      return {
        line1: event?.title ?? feed?.placeName ?? 'Live in Meridian Quay',
        line2: feed?.reporterName
          ? `${feed.reporterName} · ${feed.placeName}`
          : `${feed?.placeName ?? 'District'} · fixed camera`,
        tag: 'LIVE',
        fact: claim?.text ?? null,
        accent: event?.familyColour ?? AMBER,
      };
    }
    if (item.kind === 'package') {
      const claim = item.claimIds?.[0] ? sim.claimById(item.claimIds[0]) : null;
      return {
        line1: item.title,
        line2: `${item.package?.clips.length ?? 0} clips · recorded ${item.package?.clockLabel ?? ''}`,
        tag: 'RECORDED',
        fact: claim?.text ?? null,
        accent: AMBER,
      };
    }
    if (item.kind === 'correction') {
      return { line1: 'Correction', line2: 'Accuracy first', tag: 'CORRECTION', fact: null, accent: AMBER };
    }
    return {
      line1: 'The last broadcast before dawn',
      line2: 'Ama Boateng · KBX 9 Newsdesk',
      tag: 'STUDIO',
      fact: null,
      accent: AMBER,
    };
  }

  drawLowerThird(state, item) {
    const ctx = this.ctx;
    const info = this.lowerThirdFor(state);
    if (!info) return;
    const age = item?.seconds ?? 0;
    const slide = clamp(age / 0.5, 0, 1);
    const width = 620 + (info.fact ? 90 : 0);
    const baseY = H - 64 - (info.fact ? 128 : 104);
    const x = 44 - (1 - slide) * 60;
    ctx.save();
    ctx.globalAlpha = clamp(slide + 0.2);
    ctx.fillStyle = 'rgba(6,10,13,0.82)';
    ctx.fillRect(x, baseY, width, info.fact ? 112 : 88);
    ctx.fillStyle = info.accent ?? AMBER;
    ctx.fillRect(x, baseY, 7, info.fact ? 112 : 88);
    ctx.fillStyle = info.accent ?? AMBER;
    ctx.font = '700 19px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(info.tag, x + 22, baseY + 26);
    ctx.fillStyle = PAPER;
    ctx.font = '700 32px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(info.line1.slice(0, 58), x + 22, baseY + 58);
    ctx.fillStyle = '#b7c2c7';
    ctx.font = '600 19px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(info.line2.slice(0, 72), x + 22, baseY + 82);
    if (info.fact) {
      ctx.fillStyle = '#8e9ea6';
      ctx.font = '500 17px "Arial Narrow", Arial, sans-serif';
      ctx.fillText(`FACT LINE: ${info.fact.slice(0, 96)}`, x + 22, baseY + 104);
    }
    ctx.restore();
  }

  bugPlate() {
    if (this.bugCanvas) return this.bugCanvas;
    const canvas = document.createElement('canvas');
    canvas.width = 214;
    canvas.height = 120;
    const ctx = canvas.getContext('2d');
    const x = 24;
    const y = 0;
    ctx.fillStyle = 'rgba(6,10,13,0.82)';
    ctx.fillRect(x, y, 190, 58);
    ctx.fillStyle = AMBER;
    ctx.fillRect(x, y, 6, 58);
    ctx.fillStyle = PAPER;
    ctx.font = '700 30px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('KBX', x + 18, y + 38);
    ctx.fillStyle = AMBER;
    ctx.font = '700 30px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('9', x + 82, y + 38);
    ctx.fillStyle = '#93a1a8';
    ctx.font = '600 14px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('CALDER BAY', x + 108, y + 26);
    ctx.fillText('NIGHT DESK', x + 108, y + 44);
    ctx.fillStyle = 'rgba(6,10,13,0.8)';
    ctx.fillRect(x, y + 62, 190, 30);
    this.bugCanvas = canvas;
    return canvas;
  }

  drawBug(state) {
    const ctx = this.ctx;
    const x = W - 214;
    const y = 24;
    ctx.drawImage(this.bugPlate(), x - 24, y);
    ctx.save();
    ctx.fillStyle = PAPER;
    ctx.font = '600 19px ui-monospace, monospace';
    ctx.fillText(this.sim.clockLabel, x + 16, y + 84);
    ctx.restore();
  }

  drawLiveChip(state) {
    const ctx = this.ctx;
    const live = state.onAir && (state.kind === 'live' || state.kind === 'studio');
    const chipWidth = state.kind === 'package' ? 156 : 132;
    ctx.save();
    ctx.fillStyle = live && Math.sin(this.sim.t * 4) > -0.4 ? RED : 'rgba(232,67,63,0.55)';
    ctx.fillRect(40, 34, chipWidth, 38);
    ctx.fillStyle = '#fff';
    ctx.font = '700 20px "Arial Narrow", Arial, sans-serif';
    const label = state.kind === 'package' ? 'RECORDED' : state.kind === 'studio' ? 'STUDIO' : state.kind === 'correction' ? 'CORRECTION' : 'LIVE';
    ctx.fillText(`● ${label}`, 56, 60);
    ctx.restore();
  }

  drawTicker() {
    const ctx = this.ctx;
    const sim = this.sim;
    const entries = sim.scanner.slice(0, 9);
    const headline = entries.map((entry) => `${entry.clock} ${entry.familyLabel.toUpperCase()} — ${entry.title}`).join('   •   ');
    const text = `${headline}   •   KBX 9 CALDER BAY · THE LAST BROADCAST BEFORE DAWN   •   `;
    ctx.font = '600 18px "Arial Narrow", Arial, sans-serif';
    if (text !== this.tickerText) {
      this.tickerText = text;
      this.tickerWidth = ctx.measureText(text).width;
    }
    const y = H - 48;
    ctx.save();
    ctx.fillStyle = 'rgba(5,8,11,0.92)';
    ctx.fillRect(0, y, W, 48);
    ctx.fillStyle = AMBER;
    ctx.fillRect(0, y, 132, 48);
    ctx.fillStyle = INK;
    ctx.font = '700 26px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('KBX 9', 24, y + 32);
    ctx.fillStyle = '#cfd7da';
    ctx.font = '600 18px "Arial Narrow", Arial, sans-serif';
    ctx.beginPath();
    ctx.rect(140, y, W - 140, 48);
    ctx.clip();
    const width = Math.max(400, this.tickerWidth || 1200);
    const drawX = 150 - (this.tickerOffset % (width + 80));
    ctx.fillText(text, drawX, y + 31);
    ctx.fillText(text, drawX + width + 80, y + 31);
    ctx.restore();
  }

  gradeOverlay() {
    if (this.gradeCanvas) return this.gradeCanvas;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    // scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.055)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
    // vignette
    const gradient = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.95);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    this.gradeCanvas = canvas;
    return canvas;
  }

  drawGrade(time) {
    const ctx = this.ctx;
    ctx.drawImage(this.gradeOverlay(), 0, 0);
    // faint tracking line
    const scanY = (time * 60) % H;
    ctx.fillStyle = 'rgba(255,255,255,0.018)';
    ctx.fillRect(0, scanY, W, 24);
  }

  drawTransition() {
    const ctx = this.ctx;
    const transition = this.desk.compositor.transition;
    if (transition <= 0) return;
    const progress = clamp(1 - transition / TRANSITION_SECONDS, 0, 1);
    const sweep = Math.pow(progress, 0.55);
    const x = W * sweep;
    ctx.save();
    ctx.fillStyle = '#05080b';
    ctx.fillRect(0, 0, x, H);
    ctx.fillStyle = AMBER;
    ctx.fillRect(x - 8, 0, 8, H);
    ctx.fillStyle = 'rgba(245,179,74,0.18)';
    ctx.fillRect(x, 0, 40, H);
    ctx.restore();
  }

  render(dt) {
    const ctx = this.ctx;
    const state = this.desk.compositor.sourceState();
    const item = this.desk.compositor.current;
    if (item && item.id !== this.lastItemId) {
      this.lastItemId = item.id;
      this.tickerOffset = 0;
    }
    this.tickerOffset += dt * 120;
    this.frames += 1;

    ctx.clearRect(0, 0, W, H);
    if (!state.onAir) {
      this.drawSlate('CHANNEL DARK', 'No signal is being originated from this desk.');
    } else if (!item) {
      const studio = this.view.studioCanvas();
      if (studio) this.drawCover(studio, 0.5);
      else this.drawStudioFallback();
      ctx.save();
      ctx.fillStyle = 'rgba(5,8,11,0.55)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = PAPER;
      ctx.font = '700 54px "Arial Narrow", Arial, sans-serif';
      ctx.fillText('STANDBY', 60, 120);
      ctx.fillStyle = '#93a1a8';
      ctx.font = '600 22px "Arial Narrow", Arial, sans-serif';
      ctx.fillText('KBX 9 Newsdesk', 60, 154);
      ctx.restore();
    } else if (item.kind === 'studio') {
      const studio = this.view.studioCanvas();
      if (studio) this.drawCover(studio);
      else this.drawStudioFallback();
    } else if (item.kind === 'live') {
      const source = this.view.previewCanvas(item.feedId, 0.07);
      if (source) this.drawCover(source);
      else {
        this.drawGradientBase('#10201f');
        ctx.fillStyle = PAPER;
        ctx.font = '700 40px "Arial Narrow", Arial, sans-serif';
        ctx.fillText('LIVE SIGNAL LOST', 60, H / 2);
      }
    } else if (item.kind === 'package') {
      this.drawPackage(item);
    } else if (item.kind === 'correction') {
      this.drawCorrection(item);
    }

    this.drawGrade(this.frames / 60);
    if (state.onAir) {
      this.drawLiveChip(state);
      this.drawBug(state);
      this.drawLowerThird(state, item);
      this.drawTicker();
      this.drawTransition();
    } else {
      this.drawTransition();
    }
  }
}
