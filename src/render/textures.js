/**
 * Procedural textures. Everything is drawn at runtime into canvases: no image
 * files, no external assets, no network requests.
 */
import * as THREE from '../../vendor/three.module.min.js';

const cache = new Map();

function canvas2d(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function cached(key, factory) {
  if (!cache.has(key)) cache.set(key, factory());
  return cache.get(key);
}

export function glowTexture() {
  return cached('glow', () => {
    const { canvas, ctx } = canvas2d(128, 128);
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,244,214,0.75)');
    gradient.addColorStop(0.6, 'rgba(255,210,140,0.18)');
    gradient.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  });
}

export function smokeTexture() {
  return cached('smoke', () => {
    const { canvas, ctx } = canvas2d(128, 128);
    const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(210,210,205,0.55)');
    gradient.addColorStop(0.45, 'rgba(130,132,132,0.24)');
    gradient.addColorStop(1, 'rgba(80,84,88,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  });
}

export function starTexture() {
  return cached('star', () => {
    const { canvas, ctx } = canvas2d(32, 32);
    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.4, 'rgba(190,215,255,0.5)');
    gradient.addColorStop(1, 'rgba(140,180,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(canvas);
  });
}

export function windowTexture(seed = 1, { lit = 0.5, tint = '#a8d8ff', warm = '#ffca82', cols = 10, rows = 18 } = {}) {
  return cached(`windows:${seed}:${lit}:${tint}:${warm}:${cols}:${rows}`, () => {
    const width = 256;
    const height = 512;
    const { canvas, ctx } = canvas2d(width, height);
    ctx.fillStyle = '#10161d';
    ctx.fillRect(0, 0, width, height);
    let state = seed * 2654435761;
    const random = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const cellW = width / cols;
    const cellH = height / rows;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const isLit = random() < lit;
        const x = col * cellW + cellW * 0.2;
        const y = row * cellH + cellH * 0.22;
        const w = cellW * 0.6;
        const h = cellH * 0.5;
        if (isLit) {
          const useWarm = random() < 0.45;
          ctx.fillStyle = useWarm ? warm : tint;
          ctx.globalAlpha = 0.42 + random() * 0.58;
          ctx.fillRect(x, y, w, h);
          ctx.globalAlpha = 1;
          // occasional silhouette
          if (random() < 0.18) {
            ctx.fillStyle = 'rgba(10,14,20,0.65)';
            ctx.fillRect(x + w * 0.2, y + h * 0.25, w * 0.6, h * 0.75);
          }
        } else {
          ctx.fillStyle = 'rgba(24,36,48,0.85)';
          ctx.fillRect(x, y, w, h);
        }
      }
    }
    // mullion lines
    ctx.strokeStyle = 'rgba(6,10,14,0.75)';
    ctx.lineWidth = 1;
    for (let col = 0; col <= cols; col += 1) {
      ctx.beginPath();
      ctx.moveTo(col * cellW, 0);
      ctx.lineTo(col * cellW, height);
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
  });
}

export function windowTextureVariants() {
  return cached('window-variants', () => [
    windowTexture(3, { lit: 0.34, tint: '#9cc6e8', warm: '#ffc985' }),
    windowTexture(9, { lit: 0.52, tint: '#a9d4f4', warm: '#ffd29a' }),
    windowTexture(17, { lit: 0.22, tint: '#88a9c8', warm: '#ffbd72' }),
    windowTexture(23, { lit: 0.64, tint: '#b4dcff', warm: '#ffe0ad' }),
    windowTexture(31, { lit: 0.42, tint: '#ffd9a6', warm: '#ffb066' }),
  ]);
}

export function signTexture(lines, { width = 512, height = 160, bg = '#0a0f13', fg = '#ffcf8a', border = '#ffb347', glow = true, family = 'Arial Narrow, Arial, sans-serif', align = 'center' } = {}) {
  const text = Array.isArray(lines) ? lines : [lines];
  const key = `sign:${text.join('|')}:${width}:${height}:${bg}:${fg}:${border}`;
  return cached(key, () => {
    const { canvas, ctx } = canvas2d(width, height);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = Math.max(2, height / 40);
      ctx.strokeRect(4, 4, width - 8, height - 8);
    }
    if (glow) {
      ctx.shadowColor = fg;
      ctx.shadowBlur = 18;
    }
    ctx.fillStyle = fg;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const size = Math.min(height / (text.length + 0.6), width / Math.max(...text.map((line) => line.length)) * 1.65);
    ctx.font = `700 ${Math.max(10, size)}px ${family}`;
    text.forEach((line, index) => {
      const y = height / 2 + (index - (text.length - 1) / 2) * size * 1.12;
      ctx.fillText(line, align === 'center' ? width / 2 : 18, y);
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  });
}

export function carpetTexture() {
  return cached('carpet', () => {
    const { canvas, ctx } = canvas2d(512, 512);
    ctx.fillStyle = '#1c2328';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(120,150,150,0.06)';
    for (let i = 0; i < 512; i += 8) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
    }
    for (let i = 0; i < 70; i += 1) {
      const x = (i * 97) % 512;
      const y = (i * 181) % 512;
      ctx.fillStyle = 'rgba(4,8,10,0.16)';
      ctx.fillRect(x, y, 30, 2);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3);
    return texture;
  });
}

export function asphaltTexture() {
  return cached('asphalt', () => {
    const { canvas, ctx } = canvas2d(256, 256);
    ctx.fillStyle = '#0f141a';
    ctx.fillRect(0, 0, 256, 256);
    let state = 99;
    for (let i = 0; i < 2200; i += 1) {
      state = (state * 1664525 + 1013904223) >>> 0;
      const x = state % 256;
      state = (state * 1664525 + 1013904223) >>> 0;
      const y = state % 256;
      ctx.fillStyle = state % 3 === 0 ? 'rgba(80,92,104,0.05)' : 'rgba(0,0,0,0.14)';
      ctx.fillRect(x, y, 2, 2);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(24, 24);
    return texture;
  });
}

export function newsroomWallTexture() {
  return cached('newsroom-wall', () => {
    const { canvas, ctx } = canvas2d(512, 512);
    ctx.fillStyle = '#171d21';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(12,16,19,0.9)';
    for (let x = 0; x < 512; x += 64) ctx.fillRect(x, 0, 4, 512);
    ctx.fillStyle = 'rgba(255,190,120,0.05)';
    ctx.fillRect(0, 400, 512, 6);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 1);
    return texture;
  });
}

export function skyGlowTexture() {
  return cached('sky-glow', () => {
    const { canvas, ctx } = canvas2d(256, 256);
    const gradient = ctx.createRadialGradient(128, 200, 6, 128, 128, 150);
    gradient.addColorStop(0, 'rgba(255,170,100,0.85)');
    gradient.addColorStop(0.4, 'rgba(255,120,80,0.24)');
    gradient.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  });
}

export function graphicPanelTexture(lines, { width = 512, height = 320, bg = '#0b1116', accent = '#ffb347' } = {}) {
  const { canvas, ctx } = canvas2d(width, height);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, width - 16, height - 16);
  ctx.fillStyle = accent;
  ctx.fillRect(8, 8, 8, height - 16);
  ctx.fillStyle = '#f2efe4';
  ctx.font = '700 30px "Arial Narrow", Arial, sans-serif';
  lines.forEach((line, index) => {
    ctx.fillText(line, 34, 60 + index * 40);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function disposeCache() {
  for (const texture of cache.values()) {
    if (texture?.isTexture) texture.dispose();
  }
  cache.clear();
}
