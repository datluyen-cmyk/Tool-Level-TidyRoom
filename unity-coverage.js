const UnityCoverage = (() => {
  const grid = 24;
  const minHits = 12;
  const coverAlpha = Math.fround(.95);
  const byteThreshold = Math.ceil(coverAlpha * 255);
  const normalizedAlpha = Float32Array.from({length:256}, (_, i) => i / 255);
  const sprites = new Map();
  const samples = new WeakMap();
  const world = new WeakMap();
  const fallback = new WeakMap();
  const rectMask = {sampled: () => true};
  const prefix = 'Art/RoomSortOffline/Items/';

  async function load() {
    const encoded = window.TIDY_UNITY_COVERAGE_GZIP;
    if (!encoded) return;
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    const view = new DataView(packed.buffer), decoder = new TextDecoder();
    let offset = 0;
    const readSize = () => {
      const value = view.getUint16(offset, true);
      offset += 2;
      return value;
    };
    const readBytes = size => {
      if (offset + size > packed.length) throw Error('Dữ liệu alpha Unity bị thiếu.');
      const value = packed.subarray(offset, offset + size);
      offset += size;
      return value;
    };
    while (offset < packed.length) {
      const name = decoder.decode(readBytes(readSize()));
      const width = readSize(), height = readSize();
      if (!width || !height) {
        sprites.set(name, rectMask);
        continue;
      }
      const gridBits = readBytes(Math.ceil(grid * grid / 8));
      const sampled = i => !!(gridBits[i >> 3] & (1 << (i & 7)));
      sprites.set(name, alphaPixels(width, height, readBytes(width * height), sampled));
    }
    delete window.TIDY_UNITY_COVERAGE_GZIP;
  }

  function forSprite(path, mask) {
    // Use the same sprite that the Unity JSON references, regardless of the preview art.
    const name = path?.startsWith(prefix) && path.slice(prefix.length);
    if (sprites.has(name)) return sprites.get(name);
    if (!mask) return rectMask;
    if (!fallback.has(mask)) fallback.set(mask, {
      width: mask.maskW, height: mask.maskH,
      alpha: (x, y) => mask.alpha[(mask.maskH - y - 1) * mask.maskW + x] ? 255 : 0,
    });
    return fallback.get(mask);
  }

  function hasSprite(path) {
    return path?.startsWith(prefix) && sprites.has(path.slice(prefix.length));
  }

  function alphaPixels(width, height, bytes, sampled) {
    if (bytes.length !== width * height) throw Error('Dữ liệu alpha Unity không đúng kích thước.');
    return {width, height, alpha: (x, y) => bytes[y * width + x], sampled};
  }

  function localSamples(mask) {
    if (samples.has(mask)) return samples.get(mask);
    const points = [];
    for (let y = 0; y < grid; y++) for (let x = 0; x < grid; x++) {
      const u = Math.fround((x + .5) / grid), v = Math.fround((y + .5) / grid);
      const opaque = mask.sampled ? mask.sampled(y * grid + x)
        : mask.alpha(Math.floor(Math.fround(u * mask.width)), Math.floor(Math.fround(v * mask.height))) >= byteThreshold;
      if (opaque) points.push([u,v]);
    }
    if (!points.length) points.push([.5,.5]);
    samples.set(mask, points);
    return points;
  }

  function worldSamples(shape) {
    if (!world.has(shape)) {
      const {item, c, s, unityMask} = shape;
      const points = localSamples(unityMask).map(([u,v]) => {
        const x = (u - .5) * item.width * item.scaleX;
        const y = (v - .5) * item.height * item.scaleY;
        return [item.x + x * c - y * s, item.y + x * s + y * c];
      });
      world.set(shape, points);
    }
    return world.get(shape);
  }

  function hits({item, c, s, unityMask:mask}, x, y) {
    const dx = x - item.x, dy = y - item.y;
    const u = (dx * c + dy * s) / (item.width * item.scaleX) + .5;
    const v = (-dx * s + dy * c) / (item.height * item.scaleY) + .5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    if (mask === rectMask) return true;

    const tx = Math.min(Math.fround(Math.fround(u) * mask.width), mask.width - 1);
    const ty = Math.min(Math.fround(Math.fround(v) * mask.height), mask.height - 1);
    const x0 = Math.floor(tx), x1 = Math.min(x0 + 1, mask.width - 1);
    const y0 = Math.floor(ty), y1 = Math.min(y0 + 1, mask.height - 1);
    const bottomLeft = mask.alpha(x0,y0), bottomRight = mask.alpha(x1,y0);
    const topLeft = mask.alpha(x0,y1), topRight = mask.alpha(x1,y1);
    if (Math.min(bottomLeft,bottomRight,topLeft,topRight) >= byteThreshold) return true;
    if (Math.max(bottomLeft,bottomRight,topLeft,topRight) < byteThreshold) return false;

    // Unity interpolates normalized texels in float32, including at the threshold.
    const f = Math.fround, fx = tx - x0, fy = ty - y0;
    const left = f(1 - fx), bottom = f(1 - fy);
    const bl = f(f(normalizedAlpha[bottomLeft] * left) * bottom);
    const br = f(f(normalizedAlpha[bottomRight] * fx) * bottom);
    const tl = f(f(normalizedAlpha[topLeft] * left) * fy);
    const tr = f(f(normalizedAlpha[topRight] * fx) * fy);
    return f(f(f(bl + br) + tl) + tr) >= coverAlpha;
  }

  function countHits(points, shape, limit) {
    let count = 0;
    for (const [x,y] of points) if (hits(shape,x,y) && ++count === limit) break;
    return count;
  }

  function evaluate(lower, upper, measure = false) {
    const low = worldSamples(lower), high = worldSamples(upper);
    const lowRequired = Math.min(minHits, low.length);
    const highRequired = Math.min(minHits, high.length);
    const combinedRequired = Math.min(minHits + 1, low.length + high.length);
    const lowHits = countHits(low, upper, measure ? Infinity : lowRequired);
    if (!measure && lowHits >= lowRequired) return true;
    const highHits = countHits(high, lower, measure ? Infinity : highRequired);
    const covered = lowHits >= lowRequired || highHits >= highRequired || lowHits + highHits >= combinedRequired;
    return measure ? {lowHits, highHits, lowRequired, highRequired, combinedRequired, covered} : covered;
  }

  return {load, forSprite, hasSprite, alphaPixels, worldSamples, hits,
    covers: (lower,upper) => evaluate(lower,upper), measure: (lower,upper) => evaluate(lower,upper,true)};
})();
