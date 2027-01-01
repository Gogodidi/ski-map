import * as THREE from 'three';
import type { HeightGrid } from '../core/heightSampler.ts';

export interface CleanTerrainOverlayState {
  contours: boolean;
  slope?: boolean;
  overlayModeCode: number; // 0=none, 1=slope, 2=avalanche, 3=aspect, 4=flat
  sunEnabled: boolean;
  sunDir: [number, number, number];
  sunAltDeg: number;
  freezeEnabled: boolean;
  freezeElevationM: number;
}

export interface TerrainTopoRig {
  uniforms: Record<string, THREE.IUniform>;
  update(partial: Partial<CleanTerrainOverlayState>): void;
  setTopoZoom(zoom: number): void;
  dispose(): void;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function buildSmoothedTopoTexture(grid: HeightGrid): {
  texture: THREE.DataTexture;
  minH: number;
  rangeH: number;
} {
  const w = grid.width;
  const h = grid.height;
  const count = w * h;
  const rawH = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    rawH[i] = grid.data[i] * grid.scaleToMeters;
  }

  const smooth = (src: Float32Array): Float32Array => {
    const tmp = new Float32Array(count);
    const dst = new Float32Array(count);
    for (let r = 0; r < h; r += 1) {
      const row = r * w;
      for (let c = 0; c < w; c += 1) {
        const cL = Math.max(0, c - 1);
        const cR = Math.min(w - 1, c + 1);
        tmp[row + c] = 0.25 * (src[row + cL] + 2 * src[row + c] + src[row + cR]);
      }
    }
    for (let r = 0; r < h; r += 1) {
      const rU = Math.max(0, r - 1) * w;
      const rC = r * w;
      const rD = Math.min(h - 1, r + 1) * w;
      for (let c = 0; c < w; c += 1) {
        dst[rC + c] = 0.25 * (tmp[rU + c] + 2 * tmp[rC + c] + tmp[rD + c]);
      }
    }
    return dst;
  };

  // 1-pass binomial smooth for Sobel slope gradient; 2-pass smooth for elevation contours/ray-march
  const f = smooth(rawH);
  const d = smooth(f);

  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const v = d[i];
    if (v < minH) minH = v;
    if (v > maxH) maxH = v;
  }
  const rangeH = Math.max(1, maxH - minH);

  const dx = (grid.maxX - grid.minX) / Math.max(1, w - 1);
  const dz = (grid.maxZ - grid.minZ) / Math.max(1, h - 1);
  const rgba = new Uint8Array(count * 4);

  for (let r = 0; r < h; r += 1) {
    const rPrev = Math.max(0, r - 1) * w;
    const rCur = r * w;
    const rNext = Math.min(h - 1, r + 1) * w;
    for (let c = 0; c < w; c += 1) {
      const cPrev = Math.max(0, c - 1);
      const cNext = Math.min(w - 1, c + 1);
      const i = rCur + c;
      const s = Math.round(clamp((d[i] - minH) / rangeH, 0, 1) * 65535);
      const gx =
        (f[rPrev + cNext] +
          2 * f[rCur + cNext] +
          f[rNext + cNext] -
          (f[rPrev + cPrev] + 2 * f[rCur + cPrev] + f[rNext + cPrev])) /
        (8 * dx);
      const gz =
        (f[rNext + cPrev] +
          2 * f[rNext + c] +
          f[rNext + cNext] -
          (f[rPrev + cPrev] + 2 * f[rPrev + c] + f[rPrev + cNext])) /
        (8 * dz);
      const slopeDeg = (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
      const o = i * 4;
      rgba[o] = (s >> 8) & 0xff;
      rgba[o + 1] = s & 0xff;
      rgba[o + 2] = Math.round(255 * clamp(slopeDeg / 60, 0, 1));
      rgba[o + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(rgba, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.flipY = false;
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return { texture, minH, rangeH };
}

export const TOPO_FRAG_FUNCTIONS = /* glsl */ `
uniform sampler2D uTopoMap;
uniform vec3 uTopoMeta;
uniform vec2 uNearMin;
uniform vec2 uNearSize;
uniform vec2 uGridMax;
uniform float uNearRadius;
uniform float uContourMix;
uniform float uSlopeMix;
uniform float uOverlayMode;
uniform float uSunMix;
uniform vec3 uSunDir;
uniform float uSunAltDeg;
uniform float uFreezeMix;
uniform float uFreezeEle;
uniform float uTopoZoom;

float sampleNearHeight(vec2 xz) {
  vec2 ts = uGridMax + 1.0;
  vec2 g = clamp(((xz - uNearMin) / uNearSize) * uGridMax, vec2(0.0), uGridMax);
  vec2 i0 = min(floor(g), uGridMax - 1.0);
  vec2 f = g - i0;
  vec4 c00 = texture2D(uTopoMap, (i0 + vec2(0.5, 0.5)) / ts);
  vec4 c10 = texture2D(uTopoMap, (i0 + vec2(1.5, 0.5)) / ts);
  vec4 c01 = texture2D(uTopoMap, (i0 + vec2(0.5, 1.5)) / ts);
  vec4 c11 = texture2D(uTopoMap, (i0 + vec2(1.5, 1.5)) / ts);
  float h00 = floor(c00.r * 255.0 + 0.5) * 256.0 + floor(c00.g * 255.0 + 0.5);
  float h10 = floor(c10.r * 255.0 + 0.5) * 256.0 + floor(c10.g * 255.0 + 0.5);
  float h01 = floor(c01.r * 255.0 + 0.5) * 256.0 + floor(c01.g * 255.0 + 0.5);
  float h11 = floor(c11.r * 255.0 + 0.5) * 256.0 + floor(c11.g * 255.0 + 0.5);
  float hn = mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y) / 65535.0;
  return uTopoMeta.x + hn * uTopoMeta.y;
}

vec2 sampleNearTopo(vec2 xz) {
  vec2 ts = uGridMax + 1.0;
  vec2 g = clamp(((xz - uNearMin) / uNearSize) * uGridMax, vec2(0.0), uGridMax);
  vec2 i0 = min(floor(g), uGridMax - 1.0);
  vec2 f = g - i0;
  vec4 c00 = texture2D(uTopoMap, (i0 + vec2(0.5, 0.5)) / ts);
  vec4 c10 = texture2D(uTopoMap, (i0 + vec2(1.5, 0.5)) / ts);
  vec4 c01 = texture2D(uTopoMap, (i0 + vec2(0.5, 1.5)) / ts);
  vec4 c11 = texture2D(uTopoMap, (i0 + vec2(1.5, 1.5)) / ts);
  float h00 = floor(c00.r * 255.0 + 0.5) * 256.0 + floor(c00.g * 255.0 + 0.5);
  float h10 = floor(c10.r * 255.0 + 0.5) * 256.0 + floor(c10.g * 255.0 + 0.5);
  float h01 = floor(c01.r * 255.0 + 0.5) * 256.0 + floor(c01.g * 255.0 + 0.5);
  float h11 = floor(c11.r * 255.0 + 0.5) * 256.0 + floor(c11.g * 255.0 + 0.5);
  float hn = mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y) / 65535.0;
  float sl = mix(mix(c00.b, c10.b, f.x), mix(c01.b, c11.b, f.x), f.y) * 60.0;
  return vec2(uTopoMeta.x + hn * uTopoMeta.y, sl);
}

vec2 sampleNearGrad(vec2 xz) {
  vec2 stepSz = uNearSize / max(uGridMax, vec2(1.0));
  float hx = (sampleNearHeight(xz + vec2(stepSz.x, 0.0)) - sampleNearHeight(xz - vec2(stepSz.x, 0.0))) / (2.0 * stepSz.x);
  float hz = (sampleNearHeight(xz + vec2(0.0, stepSz.y)) - sampleNearHeight(xz - vec2(0.0, stepSz.y))) / (2.0 * stepSz.y);
  return vec2(hx, hz);
}

vec3 slopeRampLinear(float deg) {
  vec3 cFlat = vec3(0.156, 0.799, 0.474);
  vec3 c0 = vec3(0.016, 0.462, 0.171);
  vec3 c1 = vec3(0.019, 0.250, 0.509);
  vec3 c2 = vec3(0.913, 0.342, 0.003);
  vec3 c3 = vec3(0.863, 0.058, 0.058);
  vec3 c4 = vec3(0.258, 0.107, 0.922);
  if (deg < 15.0) return mix(cFlat, c0, clamp(deg / 15.0, 0.0, 1.0));
  if (deg < 25.0) return mix(c0, c1, (deg - 15.0) / 10.0);
  if (deg < 35.0) return mix(c1, c2, (deg - 25.0) / 10.0);
  if (deg < 45.0) return mix(c2, c3, (deg - 35.0) / 10.0);
  return mix(c3, c4, clamp((deg - 45.0) / 10.0, 0.0, 1.0));
}

vec4 avalancheRampLinear(float deg) {
  if (deg < 26.5) return vec4(0.0);
  vec3 c27 = vec3(0.956, 0.604, 0.008);
  vec3 c30 = vec3(0.947, 0.181, 0.009);
  vec3 c35 = vec3(0.863, 0.058, 0.058);
  vec3 c45 = vec3(0.527, 0.021, 0.645);
  vec3 c50 = vec3(0.153, 0.024, 0.694);
  float a = smoothstep(26.5, 27.5, deg);
  if (deg < 30.0) return vec4(c27, 0.56 * a);
  if (deg < 35.0) return vec4(mix(c27, c30, smoothstep(29.7, 30.5, deg)), 0.72);
  if (deg < 45.0) return vec4(mix(c30, c35, smoothstep(34.7, 35.5, deg)), 0.80);
  if (deg < 50.0) return vec4(mix(c35, c45, smoothstep(44.7, 45.5, deg)), 0.82);
  return vec4(mix(c45, c50, smoothstep(49.7, 50.5, deg)), 0.84);
}

vec3 aspectRampLinear(vec2 grad) {
  float az = mod(degrees(atan(-grad.x, grad.y)) + 360.0, 360.0);
  vec3 cN = vec3(0.013, 0.078, 0.687);
  vec3 cNE = vec3(0.001, 0.231, 0.571);
  vec3 cE = vec3(0.004, 0.296, 0.250);
  vec3 cSE = vec3(0.130, 0.366, 0.004);
  vec3 cS = vec3(0.823, 0.451, 0.003);
  vec3 cSW = vec3(0.823, 0.095, 0.004);
  vec3 cW = vec3(0.716, 0.021, 0.021);
  vec3 cNW = vec3(0.125, 0.133, 0.888);
  if (az < 45.0) return mix(cN, cNE, az / 45.0);
  if (az < 90.0) return mix(cNE, cE, (az - 45.0) / 45.0);
  if (az < 135.0) return mix(cE, cSE, (az - 90.0) / 45.0);
  if (az < 180.0) return mix(cSE, cS, (az - 135.0) / 45.0);
  if (az < 225.0) return mix(cS, cSW, (az - 180.0) / 45.0);
  if (az < 270.0) return mix(cSW, cW, (az - 225.0) / 45.0);
  if (az < 315.0) return mix(cW, cNW, (az - 270.0) / 45.0);
  return mix(cNW, cN, (az - 315.0) / 45.0);
}

vec4 flatRampLinear(float deg) {
  if (deg > 8.5) return vec4(0.0);
  vec3 cFlat = vec3(0.002, 0.468, 0.658);
  vec3 cGentle = vec3(0.913, 0.342, 0.003);
  if (deg < 4.0) return vec4(cFlat, 0.76);
  float f = smoothstep(3.8, 4.3, deg);
  float fade = 1.0 - smoothstep(7.5, 8.5, deg);
  return vec4(mix(cFlat, cGentle, f), mix(0.76, 0.56, f) * fade);
}

vec3 applySunShadow(vec3 col, vec3 wp, vec2 grad, float edgeMask) {
  if (uSunMix <= 0.001) return col;
  float dayFade = smoothstep(-2.0, 6.0, uSunAltDeg);
  float warm = 1.0 - smoothstep(5.0, 26.0, uSunAltDeg);
  vec3 nightTint = vec3(0.24, 0.31, 0.48);
  vec3 shadowTint = mix(nightTint, vec3(0.38, 0.49, 0.68), dayFade);
  vec3 sunTint = mix(vec3(1.13, 1.10, 1.04), vec3(1.24, 0.92, 0.66), warm);
  if (uSunAltDeg <= -2.0) {
    return mix(col, col * nightTint, uSunMix * edgeMask);
  }
  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 L = normalize(uSunDir);
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float hLen = max(length(L.xz), 1e-4);
  vec2 sDir = L.xz / hLen;
  float tanAlt = L.y / hLen;
  float maxH = uTopoMeta.x + uTopoMeta.y;
  float minSh = 1.0;
  float t = 18.0;
  vec2 nearMax = uNearMin + uNearSize;
  for (int i = 0; i < 24; i++) {
    vec2 p = wp.xz + sDir * t;
    float bound = min(min(p.x - uNearMin.x, nearMax.x - p.x), min(p.y - uNearMin.y, nearMax.y - p.y));
    if (bound <= uNearRadius * 0.005) break;
    float rayH = wp.y + 1.5 + t * tanAlt;
    if (rayH > maxH + 6.0) break;
    float th = sampleNearHeight(p);
    float diff = th - rayH;
    if (diff > 0.0) {
      float soft = 1.0 - smoothstep(0.0, max(4.0, t * 0.035), diff);
      minSh = min(minSh, soft);
      if (minSh < 0.02) break;
    }
    t = t * 1.24 + 14.0;
  }
  float lit = clamp(ndl * 1.28, 0.0, 1.0) * minSh;
  vec3 modCol = col * mix(shadowTint, sunTint, lit * dayFade);
  return mix(col, modCol, uSunMix * edgeMask);
}

vec3 applySunFar(vec3 col, vec3 wp) {
  if (uSunMix <= 0.001) return col;
  float dayFade = smoothstep(-2.0, 6.0, uSunAltDeg);
  float warm = 1.0 - smoothstep(5.0, 26.0, uSunAltDeg);
  vec3 nightTint = vec3(0.24, 0.31, 0.48);
  vec3 shadowTint = mix(nightTint, vec3(0.42, 0.52, 0.70), dayFade);
  vec3 sunTint = mix(vec3(1.12, 1.09, 1.03), vec3(1.22, 0.92, 0.68), warm);
  if (uSunAltDeg <= -2.0) return mix(col, col * nightTint, uSunMix);
  vec3 cr = cross(dFdx(wp), dFdy(wp));
  float cl = length(cr);
  vec3 N = cl > 1e-6 ? cr / cl : vec3(0.0, 1.0, 0.0);
  if (N.y < 0.0) N = -N;
  float ndl = clamp(dot(N, normalize(uSunDir)), 0.0, 1.0);
  float lit = clamp(ndl * 1.22, 0.0, 1.0);
  return mix(col, col * mix(shadowTint, sunTint, lit * dayFade), uSunMix);
}

vec3 applyFreezeLine(vec3 col, float el, float cd, float f0, float f1) {
  if (uFreezeMix <= 0.001 || el <= 1.5) return col;
  float distFade = 1.0 - smoothstep(f0, f1, cd);
  if (distFade <= 0.001) return col;
  float gr = max(length(vec2(dFdx(el), dFdy(el))), 0.05);
  float dEle = el - uFreezeEle;
  float warmMask = smoothstep(10.0, -36.0, dEle) * uFreezeMix * distFade;
  col = mix(col, mix(col, vec3(0.92, 0.26, 0.04), 0.42), warmMask * 0.46);
  float frostRim = smoothstep(0.0, 8.0, dEle) * (1.0 - smoothstep(10.0, 48.0, dEle)) * uFreezeMix * distFade;
  col = mix(col, vec3(0.72, 0.93, 1.0), frostRim * 0.16);
  float pxDist = abs(dEle) / gr;
  float halo = (1.0 - smoothstep(2.75, 5.2, pxDist)) * uFreezeMix * distFade;
  float core = (1.0 - smoothstep(1.35, 2.85, pxDist)) * uFreezeMix * distFade;
  col = mix(col, vec3(0.01, 0.08, 0.18), halo * 0.78);
  col = mix(col, vec3(0.02, 0.76, 1.0), core * 0.96);
  return col;
}

float contourBand(float el, float gr, float iv, float hw, float s0, float s1) {
  float sp = iv / max(gr, 1e-4);
  float lod = smoothstep(s0, s1, sp);
  float dp = abs(fract(el / iv + 0.5) - 0.5) * iv / max(gr, 1e-4);
  return lod * (1.0 - smoothstep(max(0.0, hw - 0.65), hw + 0.65, dp));
}

vec3 applyContours(vec3 base, float el, float cd, float f0, float f1) {
  if (uContourMix <= 0.001 || el <= 1.5) return base;
  float gr = length(vec2(dFdx(el), dFdy(el)));
  float mask = uContourMix * smoothstep(0.0008, 0.0045, gr) * (1.0 - smoothstep(f0, f1, cd));
  if (mask <= 0.001) return base;
  float subZ = 1.0 - smoothstep(1800.0, 3400.0, uTopoZoom);
  float a10 = contourBand(el, gr, 10.0, 0.46, 7.0, 15.0) * subZ * 0.30;
  float a20 = contourBand(el, gr, 20.0, 0.60, 5.5, 12.0) * 0.50;
  float a100 = contourBand(el, gr, 100.0, 0.95, 5.0, 11.0) * 0.82;
  float la = clamp(max(max(a10, a20), a100) * mask, 0.0, 1.0);
  float ha = clamp(max(contourBand(el, gr, 100.0, 2.1, 5.0, 11.0), contourBand(el, gr, 20.0, 1.55, 5.5, 12.0) * 0.6) * mask, 0.0, 1.0);
  float pLum = sqrt(clamp(dot(base, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0));
  vec3 cased = mix(base, vec3(0.91, 0.95, 1.0), ha * (1.0 - smoothstep(0.28, 0.68, pLum)) * 0.55);
  vec3 ink = mix(vec3(0.026, 0.068, 0.133), vec3(0.009, 0.033, 0.070), clamp(a100 / max(la, 1e-4), 0.0, 1.0));
  return mix(cased, ink, la);
}

vec3 applyNearTopo(vec3 base, vec3 wp) {
  float cd = length(wp - cameraPosition);
  float mode = uOverlayMode > 0.5 ? uOverlayMode : (uSlopeMix > 0.5 ? 1.0 : 0.0);
  if (mode < 0.5 && uContourMix <= 0.001 && uSunMix <= 0.001 && uFreezeMix <= 0.001) return base;
  vec2 tp = sampleNearTopo(wp.xz);
  vec3 col = base;
  float edgeDist = min(
    min(wp.x - uNearMin.x, uNearMin.x + uNearSize.x - wp.x),
    min(wp.z - uNearMin.y, uNearMin.y + uNearSize.y - wp.z)
  );
  float edge = smoothstep(40.0, 360.0, edgeDist);
  bool needGrad = (mode > 2.5 && mode < 3.5) || uSunMix > 0.001;
  vec2 grad = needGrad ? sampleNearGrad(wp.xz) : vec2(0.0);
  if (uSunMix > 0.001) {
    col = applySunShadow(col, vec3(wp.x, tp.x, wp.z), grad, edge);
  }
  if (mode > 0.5) {
    float pLum = sqrt(clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0));
    float sh = clamp(0.50 + 0.66 * pLum, 0.50, 1.12);
    if (mode < 1.5) {
      float sa = edge * mix(0.44, 0.78, smoothstep(1.5, 8.0, tp.y));
      col = mix(col, slopeRampLinear(tp.y) * (sh * sh), sa);
    } else if (mode < 2.5) {
      vec4 av = avalancheRampLinear(tp.y);
      if (av.a > 0.001) col = mix(col, av.rgb * (sh * sh), av.a * edge);
    } else if (mode < 3.5) {
      float sa = edge * 0.72 * smoothstep(4.0, 10.0, tp.y);
      if (sa > 0.001) col = mix(col, aspectRampLinear(grad) * (sh * sh), sa);
    } else {
      vec4 fl = flatRampLinear(tp.y);
      if (fl.a > 0.001) col = mix(col, fl.rgb * (sh * sh), fl.a * edge);
    }
  }
  col = applyFreezeLine(col, tp.x, cd, 12000.0, 21000.0);
  return applyContours(col, tp.x, cd, 10500.0, 17500.0);
}

vec3 applyTreeTopoOverlay(vec3 base, vec3 wp, float relY) {
  float mode = uOverlayMode > 0.5 ? uOverlayMode : (uSlopeMix > 0.5 ? 1.0 : 0.0);
  if (mode < 0.5 && uSunMix <= 0.001) return base;
  vec2 tp = sampleNearTopo(wp.xz);
  vec3 col = base;
  float edgeDist = min(
    min(wp.x - uNearMin.x, uNearMin.x + uNearSize.x - wp.x),
    min(wp.z - uNearMin.y, uNearMin.y + uNearSize.y - wp.z)
  );
  float edge = smoothstep(40.0, 360.0, edgeDist);
  bool needGrad = (mode > 2.5 && mode < 3.5) || uSunMix > 0.001;
  vec2 grad = needGrad ? sampleNearGrad(wp.xz) : vec2(0.0);
  if (uSunMix > 0.001) {
    col = applySunShadow(col, vec3(wp.x, tp.x, wp.z), grad, edge);
  }
  if (mode > 0.5) {
    float pLum = sqrt(clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0));
    float sh = clamp(0.55 + 0.58 * pLum, 0.55, 1.12);
    if (mode < 1.5) {
      float sa = edge * mix(0.65, 0.88, smoothstep(1.5, 8.0, tp.y));
      col = mix(col, slopeRampLinear(tp.y) * (sh * sh), sa);
    } else if (mode < 2.5) {
      vec4 av = avalancheRampLinear(tp.y);
      if (av.a > 0.001) col = mix(col, av.rgb * (sh * sh), clamp(av.a * 1.05, 0.0, 0.92) * edge);
    } else if (mode < 3.5) {
      float sa = edge * 0.78 * smoothstep(4.0, 10.0, tp.y);
      if (sa > 0.001) col = mix(col, aspectRampLinear(grad) * (sh * sh), sa);
    } else {
      vec4 fl = flatRampLinear(tp.y);
      if (fl.a > 0.001) col = mix(col, fl.rgb * (sh * sh), clamp(fl.a * 1.05, 0.0, 0.90) * edge);
    }
  }
  return col;
}
`;

export function createTerrainTopoRig(nearGrid: HeightGrid): TerrainTopoRig {
  const { texture, minH, rangeH } = buildSmoothedTopoTexture(nearGrid);
  const sizeX = Math.max(1e-3, nearGrid.maxX - nearGrid.minX);
  const sizeZ = Math.max(1e-3, nearGrid.maxZ - nearGrid.minZ);
  const nearRadius = Math.min(sizeX, sizeZ) * 0.5;
  const gridMaxX = Math.max(1, nearGrid.width - 1);
  const gridMaxZ = Math.max(1, nearGrid.height - 1);

  const state: CleanTerrainOverlayState = {
    contours: false,
    slope: false,
    overlayModeCode: 0,
    sunEnabled: false,
    sunDir: [-0.68, 0.37, 0.42],
    sunAltDeg: 30,
    freezeEnabled: false,
    freezeElevationM: 1200,
  };

  const uniforms: Record<string, THREE.IUniform> = {
    uTopoMap: { value: texture },
    uTopoMeta: { value: new THREE.Vector3(minH, rangeH, gridMaxX) },
    uNearMin: { value: new THREE.Vector2(nearGrid.minX, nearGrid.minZ) },
    uNearSize: { value: new THREE.Vector2(sizeX, sizeZ) },
    uGridMax: { value: new THREE.Vector2(gridMaxX, gridMaxZ) },
    uNearRadius: { value: nearRadius },
    uContourMix: { value: 0 },
    uSlopeMix: { value: 0 },
    uOverlayMode: { value: 0 },
    uSunMix: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.68, 0.37, 0.42) },
    uSunAltDeg: { value: 30 },
    uFreezeMix: { value: 0 },
    uFreezeEle: { value: 1200 },
    uTopoZoom: { value: 4000 },
  };

  const update = (partial: Partial<CleanTerrainOverlayState>) => {
    Object.assign(state, partial);
    uniforms.uContourMix.value = state.contours ? 1 : 0;
    uniforms.uSlopeMix.value = state.slope ? 1 : 0;
    uniforms.uOverlayMode.value = state.overlayModeCode;
    uniforms.uSunMix.value = state.sunEnabled ? 1 : 0;
    (uniforms.uSunDir.value as THREE.Vector3).set(
      state.sunDir[0],
      state.sunDir[1],
      state.sunDir[2],
    );
    uniforms.uSunAltDeg.value = state.sunAltDeg;
    uniforms.uFreezeMix.value = state.freezeEnabled ? 1 : 0;
    uniforms.uFreezeEle.value = state.freezeElevationM;
  };

  const setTopoZoom = (zoom: number) => {
    uniforms.uTopoZoom.value = zoom;
  };

  const dispose = () => {
    texture.dispose();
  };

  return { uniforms, update, setTopoZoom, dispose };
}
