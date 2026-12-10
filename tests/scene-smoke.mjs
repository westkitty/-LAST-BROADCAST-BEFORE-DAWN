/**
 * Scene-graph smoke test.
 *
 * Builds the city and the newsroom with real Three.js geometry against a jsdom
 * document and a stub 2D canvas. It cannot render (there is no WebGL context),
 * but it catches construction errors, bad Three.js APIs and update-time bugs in
 * the render layer without a GPU.
 *
 * Optional dependency: npm install --no-save jsdom
 */
import assert from 'node:assert/strict';

let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  console.log('scene-smoke: jsdom not installed - skipping (npm install --no-save jsdom)');
  process.exit(0);
}

const dom = new JSDOM('<!doctype html><canvas id="c" width="64" height="64"></canvas>', { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node' }, configurable: true });

const gradient = { addColorStop() {} };
function context2d() {
  return {
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1,
    font: '10px sans-serif', textAlign: 'left', textBaseline: 'top',
    clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {},
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    drawImage() {}, fillText() {},
    measureText(text) { return { width: String(text).length * 6 }; },
    createLinearGradient() { return gradient; },
    createRadialGradient() { return gradient; },
    putImageData() {}, getImageData() { return { data: new Uint8ClampedArray(4) }; },
  };
}
dom.window.HTMLCanvasElement.prototype.getContext = () => context2d();

const { Simulation } = await import('../src/sim/engine.js');
const { NewsDesk } = await import('../src/desk/desk.js');
const { createCity } = await import('../src/render/city.js');
const { createNewsroom } = await import('../src/render/newsroom.js');

const sim = new Simulation({ seed: 99 });
const desk = new NewsDesk({ sim, seed: 99 });
const city = createCity({ sim });
const newsroom = createNewsroom({ getFeedTexture: () => null });

assert.ok(city.group.children.length > 80, `city has only ${city.group.children.length} objects`);
let drawCalls = 0;
city.group.traverse((object) => {
  if (object.isMesh || object.isSprite || object.isPoints || object.isLine) drawCalls += 1;
});
assert.ok(drawCalls < 220, `city still needs ${drawCalls} draw calls`);
assert.ok(city.batching.batches < 60, `static batching produced ${city.batching.batches} batches`);
assert.equal(city.pickables.length, 16, 'every venue needs a pick target');
assert.equal(city.markers.size, 6, 'six reporter markers');
assert.ok(newsroom.group.children.length > 40, `newsroom has only ${newsroom.group.children.length} objects`);

for (let frame = 0; frame < 180; frame += 1) {
  sim.update(0.5);
  desk.update(0.5);
  city.update(sim, 0.5, frame * 0.5, frame / 360);
  newsroom.update({ sim, desk, time: frame * 0.5, dt: 0.5 });
}

assert.ok(sim.t >= 90, 'simulation did not advance during scene updates');
assert.ok(city.group.children.length > 80, 'city lost objects during update');

console.log(`scene-smoke: PASS — city ${city.group.children.length} objects / ${drawCalls} draw calls, 16 pickables, 6 markers; newsroom ${newsroom.group.children.length} objects; 180 update frames`);
