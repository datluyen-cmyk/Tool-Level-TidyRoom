const UnityCoverage = (() => {
  const grid = 24;
  const minHits = 3;
  const sprites = new Map();
  const samples = new WeakMap();
  const fallback = new WeakMap();
  const rectMask = {opaque: () => true};
  const prefix = 'Art/RoomSortOffline/Items/';

  async function load() {
    const encoded = window.TIDY_UNITY_COVERAGE_GZIP;
    if (!encoded) return;
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    for (const row of await new Response(stream).json()) sprites.set(row[0], row);
    delete window.TIDY_UNITY_COVERAGE_GZIP;
  }

  const bit = (bytes, index) => !!(bytes.charCodeAt(index >> 3) & (1 << (index & 7)));

  function forSprite(path, mask) {
    // Use the same sprite that the Unity JSON references, regardless of the preview art.
    const name = path?.startsWith(prefix) && path.slice(prefix.length);
    const row = sprites.get(name);
    if (row) {
      if (row.length === 1) return rectMask; // Unity uses the whole rect for unreadable textures.
      if (!row.mask) {
        const [, width, height, sampleData, pixelData] = row;
        const sampleBits = atob(sampleData), pixelBits = atob(pixelData);
        row.mask = {width, height, opaque: (x, y) => bit(pixelBits, y * width + x),
          sampled: index => bit(sampleBits, index)};
      }
      return row.mask;
    }
    if (!mask) return rectMask;
    if (!fallback.has(mask)) fallback.set(mask, {
      width: mask.maskW, height: mask.maskH,
      opaque: (x, y) => !!mask.alpha[(mask.maskH - y - 1) * mask.maskW + x],
    });
    return fallback.get(mask);
  }

  function hasSprite(path) {
    return path?.startsWith(prefix) && sprites.has(path.slice(prefix.length));
  }

  function localSamples(mask) {
    if (samples.has(mask)) return samples.get(mask);
    const points = [];
    for (let y = 0; y < grid; y++) for (let x = 0; x < grid; x++) {
      const u = Math.fround((x + .5) / grid), v = Math.fround((y + .5) / grid);
      const opaque = mask.sampled ? mask.sampled(y * grid + x)
        : mask.opaque(Math.floor(u * mask.width), Math.floor(v * mask.height));
      if (opaque) points.push([u,v]);
    }
    if (!points.length) points.push([.5,.5]);
    samples.set(mask, points);
    return points;
  }

  function worldSamples({item, c, s, unityMask}) {
    return localSamples(unityMask).map(([u,v]) => {
      const x = (u - .5) * item.width * item.scaleX;
      const y = (v - .5) * item.height * item.scaleY;
      return [item.x + x * c - y * s, item.y + x * s + y * c];
    });
  }

  function hits({item, c, s, unityMask:mask}, x, y) {
    const dx = x - item.x, dy = y - item.y;
    const u = (dx * c + dy * s) / (item.width * item.scaleX) + .5;
    const v = (-dx * s + dy * c) / (item.height * item.scaleY) + .5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    if (mask === rectMask) return true;

    // Bilinear alpha reaches 1 only when the contributing texels are opaque.
    const tx = Math.fround(Math.fround(u) * mask.width);
    const ty = Math.fround(Math.fround(v) * mask.height);
    const x0 = Math.min(Math.floor(tx), mask.width - 1), x1 = Math.min(Math.ceil(tx), mask.width - 1);
    const y0 = Math.min(Math.floor(ty), mask.height - 1), y1 = Math.min(Math.ceil(ty), mask.height - 1);
    return mask.opaque(x0, y0) && mask.opaque(x0, y1) && mask.opaque(x1, y0) && mask.opaque(x1, y1);
  }

  function covers(points, upper) {
    let needed = Math.min(minHits, points.length);
    for (const [x,y] of points) if (hits(upper,x,y) && --needed === 0) return true;
    return false;
  }

  return {load, forSprite, hasSprite, worldSamples, covers};
})();
