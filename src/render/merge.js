/**
 * Static geometry batching.
 *
 * The city is authored as hundreds of small boxes, cylinders and planes. Each
 * mesh is a draw call, so after the district is built we bake every static mesh
 * into one buffer per material signature. The material's base colour is baked
 * into a vertex-colour attribute, which lets differently tinted meshes share a
 * single white material and still look the same.
 *
 * Anything animated, picked, instanced or drawn as a sprite carries a
 * `userData.dynamic` flag (or is passed in `protect`) and is left alone.
 */
import * as THREE from '../../vendor/three.module.min.js';

const KEEP = new Set(['position', 'normal', 'uv', 'color']);

function mergeable(object) {
  if (!object.isMesh) return false;
  if (object.isInstancedMesh || object.isSkinnedMesh || object.isSprite) return false;
  if (Array.isArray(object.material)) return false;
  if (!object.geometry?.attributes?.position) return false;
  if (object.userData.noMerge) return false;
  for (const name of Object.keys(object.geometry.attributes)) {
    if (!KEEP.has(name)) return false;
  }
  return true;
}

function signature(material) {
  return [
    material.type,
    material.map?.uuid ?? '',
    material.emissiveMap?.uuid ?? '',
    material.alphaMap?.uuid ?? '',
    material.transparent ? 1 : 0,
    material.opacity,
    material.alphaTest,
    material.side,
    material.depthWrite ? 1 : 0,
    material.blending,
    material.emissive?.getHexString?.() ?? '',
    material.emissiveIntensity ?? 0,
    material.roughness ?? '',
    material.metalness ?? '',
    material.normalMap?.uuid ?? '',
    material.roughnessMap?.uuid ?? '',
    material.metalnessMap?.uuid ?? '',
    material.aoMap?.uuid ?? '',
    material.bumpMap?.uuid ?? '',
    material.flatShading ? 1 : 0,
    material.depthTest ? 1 : 0,
  ].join('|');
}

function collect(object, protect, buckets, out) {
  if (object.userData.dynamic) return;
  if (object.isMesh && !object.isInstancedMesh && !object.isSprite && !object.isPoints && !object.isLine) {
    if (protect.has(object)) return;
    if (mergeable(object)) {
      const key = signature(object.material);
      if (!buckets.has(key)) buckets.set(key, { material: object.material, geometries: [] });
      buckets.get(key).geometries.push(object);
      out.add(object);
      return;
    }
  }
  for (const child of object.children.slice()) collect(child, protect, buckets, out);
}

function bake(mesh, geometry) {
  const baked = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  baked.applyMatrix4(mesh.matrixWorld);
  return baked;
}

function combine(geometries, material) {
  let vertices = 0;
  for (const geometry of geometries) vertices += geometry.attributes.position.count;
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const color = new Float32Array(vertices * 3);
  const r = material.color?.r ?? 1;
  const g = material.color?.g ?? 1;
  const b = material.color?.b ?? 1;
  let vertex = 0;
  for (const geometry of geometries) {
    const count = geometry.attributes.position.count;
    position.set(geometry.attributes.position.array, vertex * 3);
    if (geometry.attributes.normal) normal.set(geometry.attributes.normal.array, vertex * 3);
    if (geometry.attributes.uv) uv.set(geometry.attributes.uv.array, vertex * 2);
    for (let i = 0; i < count; i += 1) {
      color[(vertex + i) * 3] = r;
      color[(vertex + i) * 3 + 1] = g;
      color[(vertex + i) * 3 + 2] = b;
    }
    vertex += count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(color, 3));
  merged.computeBoundingSphere();
  return merged;
}

function template(material) {
  const clone = material.clone();
  clone.color?.setRGB(1, 1, 1);
  clone.vertexColors = true;
  return clone;
}

export function mergeStatic(root, { protect = new Set() } = {}) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const consumed = new Set();
  for (const child of root.children.slice()) collect(child, protect, buckets, consumed);

  let merged = 0;
  let batches = 0;
  for (const bucket of buckets.values()) {
    if (bucket.geometries.length < 2) continue;
    const baked = bucket.geometries.map((mesh) => bake(mesh, mesh.geometry));
    const geometry = combine(baked, bucket.material);
    const batch = new THREE.Mesh(geometry, template(bucket.material));
    batch.name = `batch-${batches}`;
    batch.matrixAutoUpdate = false;
    batch.frustumCulled = false;
    root.add(batch);
    for (const mesh of bucket.geometries) {
      mesh.parent?.remove(mesh);
      merged += 1;
    }
    batches += 1;
  }
  return { merged, batches };
}
