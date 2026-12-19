import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// Deterministic hash-based value noise (fast, tileable in x for spheres)
function hash2(x: number, y: number, seed: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function tileableNoise(u: number, v: number, scaleX: number, scaleY: number, seed: number): number {
  const x = u * scaleX;
  const y = v * scaleY;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const ux = xf * xf * (3 - 2 * xf);
  const uy = yf * yf * (3 - 2 * yf);
  const wrapX = (n: number) => ((n % scaleX) + scaleX) % scaleX;
  const a = hash2(wrapX(xi), yi, seed);
  const b = hash2(wrapX(xi + 1), yi, seed);
  const c = hash2(wrapX(xi), yi + 1, seed);
  const d = hash2(wrapX(xi + 1), yi + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(u: number, v: number, baseX: number, baseY: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseX;
  let fy = baseY;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise(u, v, fx, fy, seed + i * 19.3) * amp;
    norm += amp;
    fx *= 2;
    fy *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function configureTex(canvas: HTMLCanvasElement, isColor: boolean, maxAniso = 8): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

export interface PlanetTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  cloudMap?: THREE.CanvasTexture;
  nightMap?: THREE.CanvasTexture;
}

/** Draw simplified geographically recognizable continent silhouettes (equirectangular lon [-180,180], lat [-90,90]) */
function drawContinentPolygons(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const toXY = (lon: number, lat: number): [number, number] => [
    ((lon + 180) / 360) * w,
    ((90 - lat) / 180) * h,
  ];
  const poly = (pts: Array<[number, number]>) => {
    ctx.beginPath();
    pts.forEach(([lon, lat], i) => {
      const [x, y] = toXY(lon, lat);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
  };

  // North America
  poly([[-168, 65], [-145, 70], [-125, 70], [-95, 70], [-78, 63], [-60, 52], [-68, 43], [-75, 35], [-81, 25], [-90, 29], [-97, 26], [-95, 19], [-83, 9], [-78, 8], [-86, 12], [-96, 15], [-106, 20], [-112, 29], [-118, 34], [-124, 42], [-126, 50], [-138, 58], [-152, 60], [-164, 55]]);
  // Greenland
  poly([[-52, 60], [-40, 65], [-20, 74], [-25, 82], [-50, 82], [-68, 76], [-56, 68]]);
  // South America
  poly([[-78, 9], [-65, 10], [-52, 2], [-35, -6], [-38, -16], [-43, -23], [-52, -33], [-62, -40], [-68, -54], [-73, -52], [-75, -40], [-71, -28], [-71, -18], [-81, -5]]);
  // Europe
  poly([[-9, 37], [-9, 43], [-2, 48], [6, 53], [10, 57], [18, 55], [26, 55], [30, 60], [22, 64], [14, 68], [28, 70], [42, 67], [58, 68], [60, 54], [46, 46], [38, 44], [28, 41], [23, 37], [15, 38], [10, 44], [4, 43], [-5, 36]]);
  // UK & Ireland
  poly([[-6, 50], [2, 51], [1, 55], [-3, 58], [-6, 56]]);
  // Africa
  poly([[-17, 15], [-16, 22], [-10, 31], [-5, 35], [10, 37], [12, 33], [24, 32], [33, 31], [41, 15], [51, 11], [41, -1], [40, -15], [35, -24], [28, -33], [18, -34], [14, -22], [12, -8], [8, 4], [-5, 5], [-14, 10]]);
  // Madagascar
  poly([[44, -25], [47, -25], [50, -13], [48, -14], [44, -20]]);
  // Eurasia / Asia
  poly([[28, 41], [35, 37], [36, 31], [44, 12], [58, 22], [52, 29], [60, 26], [66, 25], [72, 20], [77, 8], [82, 16], [88, 22], [96, 16], [102, 12], [104, 2], [108, 12], [109, 20], [116, 23], [122, 31], [122, 40], [130, 42], [138, 48], [142, 55], [158, 52], [164, 62], [178, 67], [148, 72], [122, 73], [98, 76], [72, 72], [58, 68], [48, 56], [42, 46]]);
  // Japan
  poly([[130, 31], [136, 34], [141, 38], [145, 44], [141, 44], [138, 37], [131, 33]]);
  // Indonesia / SE Asia arch
  poly([[95, 5], [104, -5], [114, -8], [118, -6], [106, -1], [98, 4]]);
  poly([[109, 1], [117, 6], [119, 1], [113, -3]]);
  // Australia
  poly([[114, -22], [122, -17], [131, -12], [136, -14], [142, -11], [148, -19], [153, -27], [150, -37], [140, -38], [132, -32], [122, -34], [115, -34], [113, -26]]);
  // New Zealand
  poly([[167, -46], [173, -41], [177, -36], [174, -42], [170, -46]]);
  // Antarctica
  poly([[-180, -72], [-140, -74], [-90, -71], [-60, -64], [-40, -72], [0, -70], [40, -69], [90, -67], [130, -68], [180, -72], [180, -90], [-180, -90]]);
}

export function createEarthTextures(maxAniso = 4): PlanetTextureSet {
  const w = 1024;
  const h = 512;

  // Mask canvas for land vs ocean
  const [maskC, maskCtx] = makeCanvas(w, h);
  maskCtx.fillStyle = '#000000';
  maskCtx.fillRect(0, 0, w, h);
  maskCtx.fillStyle = '#ffffff';
  drawContinentPolygons(maskCtx, w, h);
  const maskData = maskCtx.getImageData(0, 0, w, h).data;

  const [colorC, colorCtx] = makeCanvas(w, h);
  const colorImg = colorCtx.createImageData(w, h);

  const [bumpC, bumpCtx] = makeCanvas(w, h);
  const bumpImg = bumpCtx.createImageData(w, h);

  const [roughC, roughCtx] = makeCanvas(w, h);
  const roughImg = roughCtx.createImageData(w, h);

  const [nightC, nightCtx] = makeCanvas(w, h);
  const nightImg = nightCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    const absLat = Math.abs(lat);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const mask = maskData[idx] / 255;
      const n1 = fbm(u, v, 10, 5, 11.4, 5);
      const n2 = fbm(u, v, 28, 14, 37.9, 4);
      const micro = fbm(u, v, 64, 32, 71.3, 2);
      const coastJitter = (n1 - 0.5) * 0.62 + (micro - 0.5) * 0.14;
      const isLand = mask + coastJitter > 0.48 && absLat < 85;
      const isPolarIce = absLat > 74 + (n2 - 0.5) * 8;

      if (isPolarIce) {
        const shade = 216 + (n2 - 0.5) * 26 + (micro - 0.5) * 18;
        colorImg.data[idx] = Math.min(255, shade);
        colorImg.data[idx + 1] = Math.min(255, shade + 5);
        colorImg.data[idx + 2] = Math.min(255, shade + 12);
        bumpImg.data[idx] = bumpImg.data[idx + 1] = bumpImg.data[idx + 2] = 172 + n2 * 48;
        roughImg.data[idx] = roughImg.data[idx + 1] = roughImg.data[idx + 2] = 190;
      } else if (isLand) {
        const elev = Math.max(0, Math.min(1, n1 * 0.58 + n2 * 0.34 + micro * 0.2));
        const lon = u * 360 - 180;
        const desertBelt = Math.exp(-Math.pow((absLat - 25) / 11, 2));
        const saharaBoost = lon > -15 && lon < 62 && lat > 14 && lat < 33 ? 0.85 : 0;
        const aridity = Math.min(1, desertBelt * (0.4 + n2 * 0.65) + saharaBoost);
        const ridge = (micro - 0.5) * 26;

        // Blend vegetation -> arid ochre -> alpine rock with crisp micro relief
        let r = 36 + aridity * 142 + elev * 42 + ridge;
        let g = 86 + aridity * 58 + elev * 24 + ridge * 0.85;
        let b = 42 + aridity * 28 + elev * 16 + ridge * 0.65;

        if (elev > 0.70) {
          r = 128 + (elev - 0.70) * 260;
          g = 120 + (elev - 0.70) * 265;
          b = 114 + (elev - 0.70) * 275;
        }
        colorImg.data[idx] = Math.max(0, Math.min(255, r));
        colorImg.data[idx + 1] = Math.max(0, Math.min(255, g));
        colorImg.data[idx + 2] = Math.max(0, Math.min(255, b));

        const bumpVal = Math.max(0, Math.min(255, 132 + elev * 124));
        bumpImg.data[idx] = bumpImg.data[idx + 1] = bumpImg.data[idx + 2] = bumpVal;
        roughImg.data[idx] = roughImg.data[idx + 1] = roughImg.data[idx + 2] = 220;

        // Urban night-light clusters on temperate land belts + coastal glow
        const cityBand = absLat > 8 && absLat < 60 && elev < 0.68;
        if (cityBand) {
          const popNoise = fbm(u, v, 40, 20, 91.2, 3);
          const spark = hash2(x, y, 7.1);
          if (popNoise > 0.61 && spark > 0.68) {
            const intensity = Math.min(255, (popNoise - 0.61) * 1150);
            nightImg.data[idx] = intensity;
            nightImg.data[idx + 1] = intensity * 0.76;
            nightImg.data[idx + 2] = intensity * 0.36;
          }
        }
      } else {
        // Bathymetric ocean gradient (shallower cyan-blue near coasts)
        const shelf = Math.max(0, 1 - (0.48 - (mask + coastJitter)) * 5.0);
        const depthNoise = n1 * 0.15;
        colorImg.data[idx] = 10 + shelf * 28 + depthNoise * 16;
        colorImg.data[idx + 1] = 34 + shelf * 72 + depthNoise * 26;
        colorImg.data[idx + 2] = 86 + shelf * 78 + depthNoise * 22;
        bumpImg.data[idx] = bumpImg.data[idx + 1] = bumpImg.data[idx + 2] = 80;
        roughImg.data[idx] = roughImg.data[idx + 1] = roughImg.data[idx + 2] = 58;
      }

      colorImg.data[idx + 3] = 255;
      bumpImg.data[idx + 3] = 255;
      roughImg.data[idx + 3] = 255;
      nightImg.data[idx + 3] = 255;
    }
  }

  colorCtx.putImageData(colorImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  nightCtx.putImageData(nightImg, 0, 0);

  // Cloud deck canvas
  const [cloudC, cloudCtx] = makeCanvas(w, h);
  const cloudImg = cloudCtx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const c1 = fbm(u, v, 8, 5, 53.7, 5);
      const swirl = fbm(u + c1 * 0.08, v, 14, 7, 17.3, 3);
      const alpha = Math.max(0, Math.min(1, (swirl - 0.52) * 3.8));
      cloudImg.data[idx] = 246;
      cloudImg.data[idx + 1] = 250;
      cloudImg.data[idx + 2] = 255;
      cloudImg.data[idx + 3] = Math.floor(alpha * 228);
    }
  }
  cloudCtx.putImageData(cloudImg, 0, 0);

  return {
    map: configureTex(colorC, true, maxAniso),
    bumpMap: configureTex(bumpC, false, maxAniso),
    roughnessMap: configureTex(roughC, false, maxAniso),
    cloudMap: configureTex(cloudC, true, maxAniso),
    nightMap: configureTex(nightC, true, maxAniso),
  };
}

export function createMarsTextures(maxAniso = 4): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  const bimg = bctx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    const absLat = Math.abs(lat);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lon = u * 360 - 180;
      const idx = (y * w + x) * 4;

      const base = fbm(u, v, 8, 4, 21.5, 5);
      const detail = fbm(u, v, 24, 12, 83.2, 3);

      // Major documented albedo/elevation landmarks
      const dOlympus = Math.hypot((lon + 133.8) / 9, (lat - 18.65) / 8);
      const olympus = Math.max(0, 1 - dOlympus);
      const dValles =
        lon > -95 && lon < -30 && lat > -20 && lat < -6
          ? Math.exp(-Math.pow((lat + 13.5 + Math.sin(lon * 0.08) * 1.5) / 2.2, 2))
          : 0;
      const dHellas = Math.hypot((lon - 70.5) / 22, (lat + 42.4) / 17);
      const hellas = Math.max(0, 1 - dHellas);
      const darkBasalt =
        Math.exp(-Math.pow((lon - 65) / 28, 2) - Math.pow((lat - 8) / 18, 2)) * 0.45 +
        Math.exp(-Math.pow((lon + 25) / 30, 2) - Math.pow((lat - 42) / 22, 2)) * 0.4;

      const polar = absLat > 81 + (detail - 0.5) * 6;
      if (polar) {
        img.data[idx] = 228;
        img.data[idx + 1] = 222;
        img.data[idx + 2] = 216;
        bimg.data[idx] = bimg.data[idx + 1] = bimg.data[idx + 2] = 205;
      } else {
        const tone = base * 0.65 + detail * 0.35 - darkBasalt * 0.45 - dValles * 0.42 + hellas * 0.14;
        const r = 132 + tone * 98 + olympus * 22;
        const g = 74 + tone * 62 + olympus * 12;
        const b = 48 + tone * 40;
        img.data[idx] = Math.max(42, Math.min(242, r));
        img.data[idx + 1] = Math.max(28, Math.min(182, g));
        img.data[idx + 2] = Math.max(22, Math.min(130, b));

        const elev = Math.max(
          0,
          Math.min(255, 115 + (base - 0.45) * 115 + olympus * 135 - dValles * 110 - hellas * 90)
        );
        bimg.data[idx] = bimg.data[idx + 1] = bimg.data[idx + 2] = elev;
      }
      img.data[idx + 3] = 255;
      bimg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);

  return {
    map: configureTex(c, true, maxAniso),
    bumpMap: configureTex(bc, false, maxAniso),
  };
}

export function createSunTexture(maxAniso = 8): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const g1 = fbm(u, v, 16, 8, 3.1, 5);
      const g2 = fbm(u, v, 44, 22, 49.3, 3);
      const spot = g1 < 0.28 ? (0.28 - g1) * 2.5 : 0;
      const bright = Math.max(0, Math.min(1, 0.52 + g1 * 0.45 + g2 * 0.28 - spot));
      img.data[idx] = Math.min(255, 212 + bright * 43);
      img.data[idx + 1] = Math.min(255, 88 + bright * 148);
      img.data[idx + 2] = Math.min(255, 14 + Math.pow(bright, 2.3) * 180);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTex(c, true, maxAniso);
}

export function createJupiterTexture(maxAniso = 4): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lon = u * 360 - 180;
      const idx = (y * w + x) * 4;
      const turb = fbm(u, v, 14, 18, 15.7, 5) - 0.5;
      const bandCoord = v * 22 + turb * 1.15;
      const band = Math.sin(bandCoord * Math.PI);
      const band2 = Math.cos(v * 44 + turb * 2.1) * 0.35;
      const fine = fbm(u + turb * 0.055, v, 28, 24, 41.2, 4);

      let r = 196 + band * 34 + band2 * 16 + (fine - 0.5) * 32;
      let g = 160 + band * 30 + band2 * 14 + (fine - 0.5) * 28;
      let b = 124 + band * 26 + band2 * 11 + (fine - 0.5) * 24;

      // Subtle bluish equatorial festoons
      const eqBelt = Math.exp(-Math.pow((lat - 8) / 5.5, 2));
      const festoon = Math.max(0, fbm(u, v, 18, 10, 77.3, 3) - 0.55) * eqBelt * 1.8;
      r -= festoon * 55;
      g -= festoon * 28;
      b += festoon * 32;

      // Polar bluish-gray cyclone regions
      const polar = Math.max(0, (Math.abs(lat) - 56) / 34);
      r = r * (1 - polar * 0.42) + 92 * polar * 0.42;
      g = g * (1 - polar * 0.30) + 104 * polar * 0.30;
      b = b * (1 - polar * 0.14) + 122 * polar * 0.14;

      // Great Red Spot at ~22°S, ~-30° lon with concentric swirling collar
      const dSpot = Math.hypot((lon + 30) / 15.5, (lat + 22) / 7.8);
      if (dSpot < 1.35) {
        const s = Math.exp(-dSpot * dSpot * 2.15);
        const swirl = Math.sin(dSpot * 18 + turb * 4.5) * 14;
        const rim = Math.exp(-Math.pow((dSpot - 0.92) / 0.16, 2)) * 0.45;
        r = r * (1 - s) + (206 + swirl) * s + rim * 28;
        g = g * (1 - s) + (78 + swirl * 0.45) * s + rim * 24;
        b = b * (1 - s) + (52 + swirl * 0.35) * s + rim * 20;
      }

      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, b));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTex(c, true, maxAniso);
}

export function createSaturnTexture(maxAniso = 4): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    const band = Math.sin(v * 32) * 0.48 + Math.cos(v * 64) * 0.24 + Math.sin(v * 14) * 0.2;
    const polar = Math.max(0, (Math.abs(lat) - 62) / 28);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const n = fbm(u, v, 10, 14, 62.1, 4) - 0.5;
      // Subtle hexagonal wave shading near north pole
      const hexMod = lat > 70 ? Math.cos(u * Math.PI * 12) * 0.15 * ((lat - 70) / 20) : 0;
      let r = 216 + band * 18 + n * 18;
      let g = 194 + band * 18 + n * 16;
      let b = 148 + band * 15 + n * 14;
      r = r * (1 - polar * 0.45) + (110 + hexMod * 80) * polar * 0.45;
      g = g * (1 - polar * 0.35) + (126 + hexMod * 70) * polar * 0.35;
      b = b * (1 - polar * 0.2) + (136 + hexMod * 60) * polar * 0.2;
      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, b));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTex(c, true, maxAniso);
}

export function createSaturnRingTexture(maxAniso = 8): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(2048, 32);
  for (let x = 0; x < 2048; x++) {
    const t = x / 2048; // 0 = inner C ring, 1 = outer A ring
    let alpha = 0.0;
    let r = 220, g = 206, b = 180;
    const fine = Math.sin(t * 420) * 0.09 + Math.sin(t * 980) * 0.055 + Math.cos(t * 1750) * 0.03;

    if (t < 0.04) alpha = 0.0;
    else if (t < 0.22) {
      alpha = 0.26 + (t - 0.04) * 0.7 + fine;
      r = 168; g = 154; b = 136;
    } else if (t < 0.58) {
      alpha = 0.94 + fine;
      r = 238; g = 224; b = 196;
    } else if (t < 0.655) {
      alpha = 0.05; // crisp Cassini Division
    } else if (t < 0.94) {
      alpha = t > 0.858 && t < 0.873 ? 0.04 : 0.72 + fine; // sharp Encke Gap
      r = 214; g = 202; b = 180;
    } else if (t < 0.97) {
      alpha = 0.03;
    } else {
      alpha = 0.34;
    }
    ctx.fillStyle = `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`;
    ctx.fillRect(x, 0, 1, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createMercuryTextures(maxAniso = 4): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  const bimg = bctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lon = u * 360 - 180;
      const idx = (y * w + x) * 4;
      const base = fbm(u, v, 10, 5, 2.3, 5);
      const craters = fbm(u, v, 32, 16, 19.7, 3);
      const fine = hash2(x, y, 4.9) * 0.08;
      // Caloris Basin smooth floor (~30.5N, -170.2E)
      const dCal = Math.hypot(((lon + 170.2 + 540) % 360 - 180) / 17, (lat - 30.5) / 14);
      const calFloor = Math.max(0, 1 - dCal);
      const calRim = Math.exp(-Math.pow((dCal - 1.0) / 0.14, 2));
      const shade = 96 + base * 78 - Math.max(0, craters - 0.62) * 85 + calFloor * 26 + calRim * 30 + fine * 60;
      img.data[idx] = Math.max(42, Math.min(220, shade + 6));
      img.data[idx + 1] = Math.max(40, Math.min(212, shade + 1));
      img.data[idx + 2] = Math.max(38, Math.min(204, shade - 5));
      img.data[idx + 3] = 255;
      const bv = Math.max(0, Math.min(255, 118 + (base - 0.5) * 90 - Math.max(0, craters - 0.62) * 140 + calRim * 80));
      bimg.data[idx] = bimg.data[idx + 1] = bimg.data[idx + 2] = bv;
      bimg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  return { map: configureTex(c, true, maxAniso), bumpMap: configureTex(bc, false, maxAniso) };
}

export function createVenusTextures(maxAniso = 4): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = (v - 0.5) * Math.PI;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      // Chevron super-rotation cloud streaks
      const chevronU = u + Math.abs(Math.sin(lat)) * 0.24;
      const n1 = fbm(chevronU, v, 8, 12, 9.4, 5);
      const n2 = fbm(chevronU + n1 * 0.08, v, 16, 20, 44.1, 3);
      const band = Math.sin(v * 18 + n1 * 2.4) * 0.5 + 0.5;
      const t = n1 * 0.45 + n2 * 0.3 + band * 0.25;
      img.data[idx] = Math.min(255, 182 + t * 62);
      img.data[idx + 1] = Math.min(255, 138 + t * 72);
      img.data[idx + 2] = Math.min(255, 76 + t * 78);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: configureTex(c, true, maxAniso) };
}

export function createMoonTextures(maxAniso = 4): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  const bimg = bctx.createImageData(w, h);
  // Major lunar basaltic Maria centers [lon, lat, rx, ry]
  const maria: Array<[number, number, number, number]> = [
    [-16, 33, 22, 16], // Imbrium
    [24, 1, 16, 12],   // Tranquillitatis
    [18, 28, 14, 11],  // Serenitatis
    [-46, 16, 20, 26], // Oceanus Procellarum
    [56, 17, 9, 8],    // Crisium
    [40, -10, 12, 10], // Fecunditatis
    [-14, -18, 14, 11],// Nubium
  ];
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lon = u * 360 - 180;
      const idx = (y * w + x) * 4;
      const base = fbm(u, v, 12, 6, 31.2, 5);
      const craters = fbm(u, v, 36, 18, 63.7, 3);
      let mareMask = 0;
      for (const [mlon, mlat, rx, ry] of maria) {
        const d = Math.hypot((lon - mlon) / rx, (lat - mlat) / ry);
        mareMask = Math.max(mareMask, Math.max(0, 1 - d * 0.92 + (base - 0.5) * 0.35));
      }
      // Tycho crater bright rays (-43.3, -11.4)
      const dTycho = Math.hypot((lon + 11.36) / 1.4, (lat + 43.31) / 1.1);
      const tychoAngle = Math.atan2(lat + 43.31, lon + 11.36);
      const ray = dTycho < 42 ? Math.pow(Math.max(0, Math.sin(tychoAngle * 9.0 + base * 2.0)), 6.0) * (1 - dTycho / 42) * 0.55 : 0;

      const shade = 166 + (base - 0.5) * 58 - mareMask * 78 - Math.max(0, craters - 0.65) * 60 + ray * 70;
      img.data[idx] = Math.max(46, Math.min(242, shade));
      img.data[idx + 1] = Math.max(46, Math.min(242, shade + 1));
      img.data[idx + 2] = Math.max(50, Math.min(246, shade + 4));
      img.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 130 + (base - 0.5) * 90 - mareMask * 55 - Math.max(0, craters - 0.64) * 145));
      bimg.data[idx] = bimg.data[idx + 1] = bimg.data[idx + 2] = bv;
      bimg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  return { map: configureTex(c, true, maxAniso), bumpMap: configureTex(bc, false, maxAniso) };
}

export function createCeresTextures(maxAniso = 8): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  const bimg = bctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lon = u * 360 - 180;
      const idx = (y * w + x) * 4;
      const base = fbm(u, v, 12, 6, 19.3, 5);
      const craters = fbm(u, v, 34, 17, 55.2, 3);
      // Occator bright sodium carbonate deposits (~19.8N, -120.7E)
      const dOcc = Math.hypot((lon + 120.7) / 4.2, (lat - 19.8) / 3.4);
      const occBright = Math.exp(-dOcc * dOcc * 2.5) * 155;
      const shade = 84 + base * 66 - Math.max(0, craters - 0.62) * 78 + occBright;
      img.data[idx] = Math.max(36, Math.min(254, shade));
      img.data[idx + 1] = Math.max(36, Math.min(254, shade - 2));
      img.data[idx + 2] = Math.max(36, Math.min(254, shade - 4));
      img.data[idx + 3] = 255;
      const bv = Math.max(0, Math.min(255, 128 + (base - 0.5) * 98 - Math.max(0, craters - 0.60) * 150));
      bimg.data[idx] = bimg.data[idx + 1] = bimg.data[idx + 2] = bv;
      bimg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  return { map: configureTex(c, true, maxAniso), bumpMap: configureTex(bc, false, maxAniso) };
}

export function createEuropaTextures(maxAniso = 8): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  const bimg = bctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const n1 = fbm(u, v, 10, 5, 14.8, 5);
      const n2 = fbm(u, v, 24, 12, 81.4, 3);
      // Cracked reddish-brown tectonic lineae ridges (sharper ridge contrast)
      const crack1 = Math.abs(Math.sin((u * 16 + v * 10 + n1 * 1.9) * Math.PI));
      const crack2 = Math.abs(Math.sin((u * 11 - v * 17 + n1 * 2.1) * Math.PI));
      const lineae = Math.max(0, 1 - Math.min(crack1, crack2) * 18);
      const r = 222 - lineae * 72 + (n1 - 0.5) * 26 + (n2 - 0.5) * 18;
      const g = 216 - lineae * 108 + (n1 - 0.5) * 24 + (n2 - 0.5) * 16;
      const b = 202 - lineae * 124 + (n1 - 0.5) * 22 + (n2 - 0.5) * 14;
      img.data[idx] = Math.max(64, Math.min(250, r));
      img.data[idx + 1] = Math.max(48, Math.min(246, g));
      img.data[idx + 2] = Math.max(42, Math.min(242, b));
      img.data[idx + 3] = 255;
      const bv = Math.max(0, Math.min(255, 168 - lineae * 130 + (n2 - 0.5) * 28));
      bimg.data[idx] = bimg.data[idx + 1] = bimg.data[idx + 2] = bv;
      bimg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  return { map: configureTex(c, true, maxAniso), bumpMap: configureTex(bc, false, maxAniso) };
}

export function createTitanTextures(maxAniso = 8): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lon = u * 360 - 180;
      const idx = (y * w + x) * 4;
      const n = fbm(u, v, 8, 6, 47.6, 4);
      const band = Math.sin(v * 14 + n * 1.4) * 0.12;
      // Hints of dark north polar Kraken Mare hydrocarbon seas
      const dSea = Math.hypot((lon - 50) / 28, (lat - 68) / 14);
      const seaMask = Math.max(0, 1 - dSea) * 0.45;
      img.data[idx] = Math.max(40, Math.min(240, (206 + n * 34 + band * 40) * (1 - seaMask * 0.55)));
      img.data[idx + 1] = Math.max(30, Math.min(198, (148 + n * 28 + band * 30) * (1 - seaMask * 0.6)));
      img.data[idx + 2] = Math.max(18, Math.min(125, (64 + n * 22 + band * 15) * (1 - seaMask * 0.45)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: configureTex(c, true, maxAniso) };
}

export function createNeptuneTexture(maxAniso = 4): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lon = u * 360 - 180;
      const idx = (y * w + x) * 4;
      const turb = fbm(u, v, 10, 14, 6.2, 4) - 0.5;
      const band = Math.sin(v * 20 + turb * 1.1) * 0.5 + 0.5;
      let r = 34 + band * 34;
      let g = 78 + band * 56;
      let b = 178 + band * 64;
      // Great Dark Spot (-20, -35)
      const dSpot = Math.hypot((lon + 35) / 15, (lat + 20) / 8);
      if (dSpot < 1.2) {
        const s = Math.exp(-dSpot * dSpot * 2.4);
        r *= 1 - s * 0.48;
        g *= 1 - s * 0.42;
        b *= 1 - s * 0.25;
      }
      // Bright methane cirrus streaks
      const cirrus = Math.max(0, fbm(u * 1.8, v, 18, 22, 91.5, 3) - 0.72) * 3.8;
      r = Math.min(255, r + cirrus * 165);
      g = Math.min(255, g + cirrus * 172);
      b = Math.min(255, b + cirrus * 180);
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTex(c, true, maxAniso);
}

export function createPlutoTextures(maxAniso = 4): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  const bimg = bctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = 90 - v * 180;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const lon = u * 360 - 180;
      const idx = (y * w + x) * 4;
      const n = fbm(u, v, 10, 6, 12.1, 4);
      // Heart-shaped Tombaugh Regio / Sputnik Planitia (~25N, 175E)
      const dLeft = Math.hypot(((lon - 160 + 540) % 360 - 180) / 18, (lat - 24) / 22);
      const dRight = Math.hypot(((lon - 190 + 540) % 360 - 180) / 18, (lat - 22) / 20);
      const heart = Math.max(Math.max(0, 1 - dLeft * 0.96), Math.max(0, 1 - dRight * 0.98));
      // Dark equatorial tholin belt (Cthulhu Macula)
      const tholin = Math.exp(-Math.pow((lat + 6) / 16, 2)) * (0.45 + 0.55 * n) * (1 - heart);

      let r = 178 + (n - 0.5) * 46 - tholin * 92 + heart * 62;
      let g = 152 + (n - 0.5) * 42 - tholin * 88 + heart * 74;
      let b = 132 + (n - 0.5) * 38 - tholin * 76 + heart * 86;
      img.data[idx] = Math.max(48, Math.min(248, r));
      img.data[idx + 1] = Math.max(36, Math.min(242, g));
      img.data[idx + 2] = Math.max(30, Math.min(238, b));
      img.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 130 + (n - 0.5) * 95 - heart * 65));
      bimg.data[idx] = bimg.data[idx + 1] = bimg.data[idx + 2] = bv;
      bimg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  return { map: configureTex(c, true, maxAniso), bumpMap: configureTex(bc, false, maxAniso) };
}

export function createPlanetTextureSetById(id: string, maxAniso = 4): PlanetTextureSet {
  switch (id) {
    case 'earth': return createEarthTextures(maxAniso);
    case 'mars': return createMarsTextures(maxAniso);
    case 'mercury': return createMercuryTextures(maxAniso);
    case 'venus': return createVenusTextures(maxAniso);
    case 'moon': return createMoonTextures(maxAniso);
    case 'ceres': return createCeresTextures(maxAniso);
    case 'jupiter': return { map: createJupiterTexture(maxAniso) };
    case 'europa': return createEuropaTextures(maxAniso);
    case 'saturn': return { map: createSaturnTexture(maxAniso) };
    case 'titan': return createTitanTextures(maxAniso);
    case 'uranus': return createSimplePlanetTexture([112, 194, 210], [176, 232, 240], true, 4.7, false, maxAniso);
    case 'neptune': return { map: createNeptuneTexture(maxAniso) };
    case 'pluto': return createPlutoTextures(maxAniso);
    default: return createSimplePlanetTexture([130, 134, 142], [190, 194, 202], false, 9.1, true, maxAniso);
  }
}

export function createSimplePlanetTexture(
  baseRgb: [number, number, number],
  accentRgb: [number, number, number],
  banded: boolean,
  seed: number,
  cratered = false,
  maxAniso = 8
): PlanetTextureSet {
  const w = 1024;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  const bimg = bctx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      let t = fbm(u, v, banded ? 6 : 12, banded ? 18 : 6, seed, 4);
      if (banded) {
        t = t * 0.45 + (Math.sin(v * 20 + t * 2) * 0.5 + 0.5) * 0.55;
      }
      if (cratered) {
        const cr = fbm(u, v, 28, 14, seed + 17, 3);
        if (cr > 0.72) t -= (cr - 0.72) * 1.4;
      }
      t = Math.max(0, Math.min(1, t));
      img.data[idx] = baseRgb[0] * (1 - t) + accentRgb[0] * t;
      img.data[idx + 1] = baseRgb[1] * (1 - t) + accentRgb[1] * t;
      img.data[idx + 2] = baseRgb[2] * (1 - t) + accentRgb[2] * t;
      img.data[idx + 3] = 255;

      const bv = Math.floor(t * 255);
      bimg.data[idx] = bimg.data[idx + 1] = bimg.data[idx + 2] = bv;
      bimg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  return {
    map: configureTex(c, true, maxAniso),
    bumpMap: configureTex(bc, false, maxAniso),
  };
}

export function createGlowSpriteTexture(innerColor: string, midColor: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.28, midColor);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStarSpriteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.08, 'rgba(255,255,255,0.96)');
  g.addColorStop(0.22, 'rgba(215,235,255,0.42)');
  g.addColorStop(0.45, 'rgba(180,210,255,0.08)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-resolution procedural Milky Way galactic band + deep indigo/dust nebula sky sphere texture.
 */
export function createDeepSpaceSkyTexture(maxAniso = 8): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = (v - 0.5) * Math.PI;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const planeWave = Math.sin(u * Math.PI * 2 + 0.7) * 0.28;
      const dPlane = Math.abs(lat - planeWave);
      const band = Math.exp(-Math.pow(dPlane / 0.30, 2));
      const coreBoost = Math.exp(-Math.pow((u - 0.52) / 0.19, 2)) * band;

      const neb1 = fbm(u, v, 10, 5, 27.4, 5);
      const neb2 = fbm(u + neb1 * 0.11, v, 24, 12, 71.9, 4);
      const dustLane = Math.max(0, 1 - Math.abs(lat - planeWave + (neb1 - 0.5) * 0.14) * 11.5) * neb2;

      const blueHaze = band * (0.32 + neb1 * 0.68) * (1 - dustLane * 0.56);
      const warmCore = coreBoost * (0.45 + neb2 * 0.65) * (1 - dustLane * 0.62);

      const r = 2 + blueHaze * 16 + warmCore * 46 + Math.max(0, neb2 - 0.56) * band * 24;
      const g = 3 + blueHaze * 26 + warmCore * 32 + Math.max(0, neb1 - 0.55) * band * 20;
      const b = 8 + blueHaze * 50 + warmCore * 24 + Math.max(0, neb2 - 0.52) * band * 36;

      img.data[idx] = Math.min(255, r);
      img.data[idx + 1] = Math.min(255, g);
      img.data[idx + 2] = Math.min(255, b);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  for (let i = 0; i < 6500; i++) {
    const sx = Math.random() * w;
    const u = sx / w;
    const planeY = (0.5 + (Math.sin(u * Math.PI * 2 + 0.7) * 0.28) / Math.PI) * h;
    const spread = (Math.random() - 0.5) * 2 * (Math.random() * 140);
    const sy = Math.max(0, Math.min(h - 1, planeY + spread));
    const alpha = 0.14 + Math.random() * 0.52;
    const sz = Math.random() > 0.92 ? 1.8 : 1.05;
    const tint = i % 3 === 0 ? `rgba(255,228,188,${alpha})` : `rgba(196,226,255,${alpha})`;
    ctx.fillStyle = tint;
    ctx.fillRect(sx, sy, sz, sz);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Photovoltaic cell grid texture for ISS solar arrays.
 */
export function createSolarPanelTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#3b260c';
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 16) {
    for (let x = 0; x < 128; x += 16) {
      ctx.fillStyle = (x + y) % 32 === 0 ? '#a96f24' : '#8f5c1e';
      ctx.fillRect(x + 1, y + 1, 14, 14);
      ctx.fillStyle = 'rgba(255,220,150,0.18)';
      ctx.fillRect(x + 2, y + 2, 12, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

