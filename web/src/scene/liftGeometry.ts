import * as THREE from 'three';

/* -------------------------------------------------------------------------- */
/*  Metadata inference helpers (seats / bubble hood)                          */
/* -------------------------------------------------------------------------- */

const HOOD_RE = /フード|hood|bubble/i;
const FAST_RE = /高速|フード|エクスプレス|hood|bubble|express|high[- ]?speed/i;

const CHAIR_SEAT_PATTERNS: ReadonlyArray<{ re: RegExp; seats: number }> = [
  { re: /シングル|single|1人|一人/i, seats: 1 },
  { re: /ペア|pair|double|ロマンス|2人|二人/i, seats: 2 },
  { re: /トリプル|triple|3人|三人/i, seats: 3 },
  { re: /クワッド|quad|4人|四人/i, seats: 4 },
  { re: /6人|六人|six|6-seater/i, seats: 6 },
  { re: /8人|八人|eight|8-seater/i, seats: 8 },
];

function collectNames(
  name: string | null | undefined,
  names: Record<string, string> | undefined,
): string[] {
  const out: string[] = [];
  if (name) out.push(name);
  if (names) {
    for (const v of Object.values(names)) {
      if (v) out.push(v);
    }
  }
  return out;
}

export function inferLiftHood(
  liftType: string,
  bubble: boolean | null | undefined,
  name: string | null | undefined,
  names?: Record<string, string>,
): boolean {
  if (liftType !== 'chair_lift') return false;
  if (bubble === false) return false;
  if (bubble === true) return true;
  return collectNames(name, names).some((s) => HOOD_RE.test(s));
}

export function inferLiftSeats(
  liftType: string,
  occupancy: number | null | undefined,
  name: string | null | undefined,
  names?: Record<string, string>,
  bubble?: boolean | null,
): number {
  if (occupancy && occupancy > 0) {
    return liftType === 'cable_car'
      ? Math.max(1, Math.min(80, Math.round(occupancy)))
      : Math.max(1, Math.min(12, Math.round(occupancy)));
  }

  const allNames = collectNames(name, names);

  if (liftType === 'chair_lift') {
    for (const { re, seats } of CHAIR_SEAT_PATTERNS) {
      if (allNames.some((s) => re.test(s))) return seats;
    }
    const isHood = inferLiftHood(liftType, bubble, name, names);
    if (isHood || allNames.some((s) => FAST_RE.test(s))) return 4;
    return 2;
  }

  if (liftType === 'gondola' || liftType === 'mixed_lift') {
    if (allNames.some((s) => /10人|ten|10-seater/i.test(s))) return 10;
    if (allNames.some((s) => /6人|six|6-seater/i.test(s))) return 6;
    if (allNames.some((s) => /4人|four|4-seater/i.test(s))) return 4;
    return 8;
  }

  if (liftType === 'cable_car') return 60;
  return 2;
}

/* -------------------------------------------------------------------------- */
/*  Custom metallic & reflective panoramic glass shader material              */
/* -------------------------------------------------------------------------- */

const LIFT_SURFACE_VERT = /* glsl */ `
attribute float aSurface;

varying vec3 vColor;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying float vSurface;
varying float vFogDepth;

void main() {
  #ifdef USE_COLOR
  vColor = color;
  #else
  vColor = vec3(0.8);
  #endif
  vSurface = aSurface;

  mat4 instMat = mat4(1.0);
  #ifdef USE_INSTANCING
  instMat = instanceMatrix;
  #endif

  vec4 localPos = instMat * vec4(position, 1.0);
  vec4 worldPos = modelMatrix * localPos;
  vWorldPos = worldPos.xyz;

  mat3 nMat = mat3(modelMatrix) * mat3(instMat);
  vWorldNormal = normalize(nMat * normal);

  vec4 mvPos = viewMatrix * worldPos;
  vFogDepth = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const LIFT_SURFACE_FRAG = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uOpacity;

varying vec3 vColor;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying float vSurface;
varying float vFogDepth;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(vec3(-0.55, 0.72, -0.42));

  float ndl = max(dot(N, L), 0.0);
  float hemi = 0.5 + 0.5 * N.y;
  vec3 skyAmb = mix(vec3(0.58, 0.66, 0.76), vec3(0.95, 0.98, 1.0), hemi);
  vec3 lit = vColor * (skyAmb * 0.68 + vec3(1.0, 0.97, 0.92) * ndl * 0.62);

  vec3 R = reflect(-V, N);
  if (vSurface > 1.5) {
    // Surface 2: reflective panoramic glass / tinted bubble hood
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    float skyGrad = smoothstep(-0.15, 0.55, R.y);
    vec3 envRefl = mix(vec3(0.09, 0.14, 0.22), vec3(0.68, 0.80, 0.94), skyGrad);
    float spec = pow(max(dot(R, L), 0.0), 48.0) * 0.65;
    vec3 glassBase = mix(vColor * 0.62, envRefl, clamp(0.32 + 0.58 * fresnel, 0.0, 0.92));
    lit = glassBase + vec3(1.0, 0.98, 0.94) * spec;
  } else if (vSurface > 0.5) {
    // Surface 1: brushed / galvanized steel
    float spec = pow(max(dot(R, L), 0.0), 24.0) * 0.48;
    float skyRim = smoothstep(0.05, 0.75, R.y) * 0.10;
    lit += vec3(0.84, 0.90, 0.98) * (spec + skyRim);
  }

  float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
  vec3 outRgb = mix(lit, uFogColor, fogFactor);
  gl_FragColor = vec4(outRgb, uOpacity);
}
`;

export function createLiftSurfaceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: LIFT_SURFACE_VERT,
    fragmentShader: LIFT_SURFACE_FRAG,
    vertexColors: true,
    uniforms: {
      uFogColor: { value: new THREE.Color(0xd4e5f6) },
      uFogNear: { value: 8500 },
      uFogFar: { value: 23500 },
      uOpacity: { value: 1.0 },
    },
  });
}

/* -------------------------------------------------------------------------- */
/*  Procedural Geometry Builder Utility                                       */
/* -------------------------------------------------------------------------- */

const Y_UP = new THREE.Vector3(0, 1, 0);

class LiftMeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly surfaces: number[] = [];
  private readonly tmpColor = new THREE.Color();

  private appendGeometry(
    geo: THREE.BufferGeometry,
    hexColor: number,
    surface: number,
  ): void {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    if (!nonIdx.attributes.normal) {
      nonIdx.computeVertexNormals();
    }
    const pos = nonIdx.attributes.position as THREE.BufferAttribute;
    const norm = nonIdx.attributes.normal as THREE.BufferAttribute;
    this.tmpColor.setHex(hexColor);
    const cr = this.tmpColor.r;
    const cg = this.tmpColor.g;
    const cb = this.tmpColor.b;

    for (let i = 0; i < pos.count; i += 1) {
      this.positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      this.normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      this.colors.push(cr, cg, cb);
      this.surfaces.push(surface);
    }

    if (nonIdx !== geo) nonIdx.dispose();
    geo.dispose();
  }

  addBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    hexColor: number,
    surface = 0,
    rotX = 0,
    rotY = 0,
    rotZ = 0,
  ): void {
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    if (rotX !== 0) geo.rotateX(rotX);
    if (rotY !== 0) geo.rotateY(rotY);
    if (rotZ !== 0) geo.rotateZ(rotZ);
    geo.translate(cx, cy, cz);
    this.appendGeometry(geo, hexColor, surface);
  }

  addCylinder(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    rTop: number,
    rBot: number,
    radialSegs: number,
    hexColor: number,
    surface = 1,
    openEnded = false,
  ): void {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 1e-4) return;
    const geo = new THREE.CylinderGeometry(rTop, rBot, len, radialSegs, 1, openEnded);
    const quat = new THREE.Quaternion().setFromUnitVectors(Y_UP, dir.normalize());
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    geo.applyMatrix4(new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1)));
    this.appendGeometry(geo, hexColor, surface);
  }

  addTubePath(
    points: ReadonlyArray<[number, number, number]>,
    radius: number,
    radialSegs: number,
    hexColor: number,
    surface = 1,
  ): void {
    for (let i = 1; i < points.length; i += 1) {
      const a = new THREE.Vector3(...points[i - 1]);
      const b = new THREE.Vector3(...points[i]);
      this.addCylinder(a, b, radius, radius, radialSegs, hexColor, surface, false);
    }
  }

  addOctagonFrustum(
    wBot: number,
    dBot: number,
    yBot: number,
    height: number,
    wTopScale: number,
    dTopScale: number,
    hexColor: number,
    surface = 0,
  ): void {
    const profile: ReadonlyArray<[number, number]> = [
      [-0.36, -0.5],
      [0.36, -0.5],
      [0.5, -0.34],
      [0.5, 0.34],
      [0.36, 0.5],
      [-0.36, 0.5],
      [-0.5, 0.34],
      [-0.5, -0.34],
    ];
    const verts: number[] = [];
    const idx: number[] = [];
    for (let layer = 0; layer < 2; layer += 1) {
      const y = yBot + layer * height;
      const sx = wBot * (layer === 1 ? wTopScale : 1);
      const sz = dBot * (layer === 1 ? dTopScale : 1);
      for (const [px, pz] of profile) {
        verts.push(px * sx, y, pz * sz);
      }
    }
    for (let i = 0; i < 8; i += 1) {
      const next = (i + 1) % 8;
      // Side quad
      idx.push(i, next, i + 8, next, next + 8, i + 8);
      // Bottom & top fan caps
      if (i > 0 && i < 7) {
        idx.push(0, next, i);
        idx.push(8, i + 8, next + 8);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    const nonIdx = geo.toNonIndexed();
    geo.dispose();
    nonIdx.computeVertexNormals();
    this.appendGeometry(nonIdx, hexColor, surface);
  }

  addGableRoof(
    w: number,
    d: number,
    yBase: number,
    yRidge: number,
    sunlitHex: number,
    shadedHex: number,
    gableHex: number,
  ): void {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const pushTri = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      hex: number,
    ) => {
      const e1 = new THREE.Vector3(bx - ax, by - ay, bz - az);
      const e2 = new THREE.Vector3(cx - ax, cy - ay, cz - az);
      const n = e1.cross(e2).normalize();
      this.tmpColor.setHex(hex);
      const cr = this.tmpColor.r;
      const cg = this.tmpColor.g;
      const cb = this.tmpColor.b;
      this.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      this.normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
      this.colors.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);
      this.surfaces.push(0, 0, 0);
    };

    // Left sunlit slope
    pushTri(-hw, yBase, hd, 0, yRidge, hd, 0, yRidge, -hd, sunlitHex);
    pushTri(-hw, yBase, hd, 0, yRidge, -hd, -hw, yBase, -hd, sunlitHex);
    // Right shaded slope
    pushTri(hw, yBase, -hd, 0, yRidge, -hd, 0, yRidge, hd, shadedHex);
    pushTri(hw, yBase, -hd, 0, yRidge, hd, hw, yBase, hd, shadedHex);
    // Front & back gable triangles
    pushTri(-hw, yBase, hd, hw, yBase, hd, 0, yRidge, hd, gableHex);
    pushTri(hw, yBase, -hd, -hw, yBase, -hd, 0, yRidge, -hd, gableHex);
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('aSurface', new THREE.Float32BufferAttribute(this.surfaces, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}

/* -------------------------------------------------------------------------- */
/*  High-detail Tower, Head, Station, and Carrier builders                    */
/* -------------------------------------------------------------------------- */

const COL_CONCRETE = 0x8b95a2;
const COL_STEEL = 0x7b8999;
const COL_STEEL_DARK = 0x3b4654;
const COL_RUBBER = 0x202730;
const COL_WALL = 0xdce5ee;
const COL_SLATE = 0x455364;
const COL_SNOW_SUN = 0xf6f9fc;
const COL_GLASS_DARK = 0x1c2b3d;
const COL_GONDOLA_RED = 0xc82838;
const COL_NAVY = 0x1c314a;
const COL_SEAT_PAD = 0x19477c;
const COL_HOOD_GLASS = 0x3f7ab5;
const COL_TIMBER = 0x8f5b3c;
const COL_ROOF_STEEL = 0x2f4356;
const COL_SKYLIGHT = 0x6ea8d6;
const COL_ACCENT_AMBER = 0xd97706;
const COL_SAFETY_YELLOW = 0xeab308;

export function buildTowerMastGeometry(): THREE.BufferGeometry {
  const b = new LiftMeshBuilder();
  // Embedded concrete pedestal footing (y = -0.15..0.06, width 2.2)
  b.addBox(0, -0.045, 0, 2.2, 0.21, 2.2, COL_CONCRETE, 0);
  // Chamfered steel base collar
  b.addCylinder(
    new THREE.Vector3(0, 0.05, 0),
    new THREE.Vector3(0, 0.11, 0),
    0.84,
    0.96,
    12,
    COL_STEEL_DARK,
    1,
  );
  // Smooth 12-sided tapered galvanized steel tubular pylon
  b.addCylinder(
    new THREE.Vector3(0, 0.06, 0),
    new THREE.Vector3(0, 1.0, 0),
    0.36,
    0.72,
    12,
    COL_STEEL,
    1,
  );
  // Bright yellow ski-resort lower safety pad sleeve (y = 0.06..0.22)
  b.addCylinder(
    new THREE.Vector3(0, 0.06, 0),
    new THREE.Vector3(0, 0.22, 0),
    0.76,
    0.82,
    12,
    COL_SAFETY_YELLOW,
    0,
  );
  // Bolted steel flange rings
  for (const fy of [0.33, 0.66, 0.96]) {
    const r = 0.72 + (0.36 - 0.72) * fy + 0.08;
    b.addCylinder(
      new THREE.Vector3(0, fy - 0.014, 0),
      new THREE.Vector3(0, fy + 0.014, 0),
      r,
      r,
      12,
      COL_STEEL_DARK,
      1,
    );
  }
  // Vertical maintenance ladder rails & rungs along +Z face
  for (const lx of [-0.18, 0.18]) {
    b.addCylinder(
      new THREE.Vector3(lx, 0.08, 0.74),
      new THREE.Vector3(lx, 0.98, 0.45),
      0.032,
      0.032,
      6,
      COL_STEEL_DARK,
      1,
    );
  }
  for (let i = 1; i <= 11; i += 1) {
    const t = i / 12;
    const ry = 0.08 + t * 0.90;
    const rz = 0.74 + t * (0.45 - 0.74);
    b.addBox(0, ry, rz, 0.36, 0.02, 0.025, COL_STEEL_DARK, 1);
  }
  return b.build();
}

export function buildTowerHeadGeometry(gauge: number, isHeavy: boolean): THREE.BufferGeometry {
  const b = new LiftMeshBuilder();
  const beamW = gauge * 2 + (isHeavy ? 1.5 : 1.0);
  const beamH = isHeavy ? 0.68 : 0.48;
  const beamD = isHeavy ? 0.78 : 0.56;
  const armY = 0.12;

  // Central cylindrical tower cap & collar hub
  b.addCylinder(
    new THREE.Vector3(0, -0.45, 0),
    new THREE.Vector3(0, 0.42, 0),
    isHeavy ? 0.72 : 0.54,
    isHeavy ? 0.68 : 0.50,
    12,
    COL_STEEL_DARK,
    1,
  );

  // Horizontal steel crossarm I-beam
  b.addBox(0, armY, 0, beamW, beamH, beamD, COL_STEEL, 1);
  b.addBox(0, armY + beamH * 0.52, 0, beamW + 0.16, 0.10, beamD + 0.24, COL_STEEL_DARK, 1);
  b.addBox(0, armY - beamH * 0.52, 0, beamW + 0.16, 0.10, beamD + 0.24, COL_STEEL_DARK, 1);

  // Angled twin gusset diagonal braces meeting the pylon at y = -1.9
  for (const side of [-1, 1]) {
    b.addTubePath(
      [
        [side * gauge * 0.72, armY - beamH * 0.4, 0],
        [side * 0.22, -1.9, 0],
      ],
      isHeavy ? 0.17 : 0.12,
      8,
      COL_STEEL,
      1,
    );
  }

  // Service maintenance catwalk platform (z = -0.9..+0.9, x = -gauge..+gauge)
  const platW = gauge * 2 - 0.1;
  const platY = armY + beamH * 0.5 + 0.08;
  b.addBox(0, platY, 0, platW, 0.10, 1.8, COL_STEEL_DARK, 1);

  // Perimeter safety handrail posts & top rail
  const railH = 0.92;
  for (const rz of [-0.84, 0.84]) {
    b.addBox(0, platY + railH, rz, platW, 0.06, 0.06, COL_STEEL, 1);
    b.addBox(0, platY + railH * 0.52, rz, platW, 0.04, 0.04, COL_STEEL, 1);
    for (let i = 0; i <= 4; i += 1) {
      const px = -platW * 0.48 + (i / 4) * platW * 0.96;
      b.addBox(px, platY + railH * 0.5, rz, 0.055, railH, 0.055, COL_STEEL, 1);
    }
  }

  // Detailed Multi-Wheel Sheave Batteries at x = -gauge and x = +gauge
  const wheelR = isHeavy ? 0.36 : 0.30;
  const wheelSpan = isHeavy ? 4.6 : 4.2;
  for (const side of [-1, 1]) {
    const sx = side * gauge;
    // Articulated rocker arm bar
    b.addBox(sx, 0.0, 0, isHeavy ? 0.42 : 0.32, 0.26, wheelSpan, COL_STEEL_DARK, 1);
    // Top cable catcher guard bar
    b.addBox(sx, wheelR + 0.26, 0, 0.28, 0.08, wheelSpan + 0.2, COL_STEEL, 1);
    // 6 individual cylindrical rubber-lined sheave wheels
    for (let w = 0; w < 6; w += 1) {
      const wz = -wheelSpan * 0.42 + (w / 5) * wheelSpan * 0.84;
      // Dark rubber rim
      b.addCylinder(
        new THREE.Vector3(sx - 0.14, -0.02, wz),
        new THREE.Vector3(sx + 0.14, -0.02, wz),
        wheelR,
        wheelR,
        10,
        COL_RUBBER,
        0,
      );
      // Alternating metallic steel hub
      b.addCylinder(
        new THREE.Vector3(sx - 0.18, -0.02, wz),
        new THREE.Vector3(sx + 0.18, -0.02, wz),
        wheelR * 0.46,
        wheelR * 0.46,
        8,
        COL_STEEL,
        1,
      );
    }
  }

  return b.build();
}

export function buildStationGeometry(enclosed: boolean): THREE.BufferGeometry {
  const b = new LiftMeshBuilder();

  if (enclosed) {
    // High-detail Alpine Gondola / Cable Car / Mixed Terminal
    // Deep terraced concrete foundation plinth (prevents floating on steep slopes)
    b.addBox(0, -0.50, 0, 1.06, 1.0, 1.06, COL_CONCRETE, 0);
    // Cantilevered snow-white boarding terrace deck (y = 0.0..0.07)
    b.addBox(0, 0.035, 0, 1.12, 0.07, 1.12, COL_SNOW_SUN, 0);
    // Dark steel perimeter deck fascia trim
    b.addBox(0, 0.015, 0, 1.135, 0.03, 1.135, COL_STEEL_DARK, 1);

    // Boarding terrace perimeter safety handrails along side decks
    for (const sx of [-0.54, 0.54]) {
      b.addBox(sx, 0.14, 0, 0.012, 0.012, 1.06, COL_STEEL, 1);
      b.addBox(sx, 0.105, 0, 0.008, 0.008, 1.06, COL_STEEL, 1);
      for (let p = -4; p <= 4; p += 1) {
        b.addBox(sx, 0.105, p * 0.125, 0.012, 0.07, 0.012, COL_STEEL_DARK, 1);
      }
    }

    // Lower alpine slate-grey masonry plinth walls (y = 0.07..0.34)
    b.addBox(-0.45, 0.205, 0, 0.08, 0.27, 0.94, COL_SLATE, 0);
    b.addBox(0.45, 0.205, 0, 0.08, 0.27, 0.94, COL_SLATE, 0);
    // Recessed side service doors
    for (const sx of [-0.495, 0.495]) {
      b.addBox(sx, 0.18, -0.24, 0.018, 0.21, 0.12, COL_STEEL_DARK, 1);
    }

    // Structural exposed steel framing columns
    for (const cx of [-0.47, 0.47]) {
      for (const cz of [-0.46, -0.22, 0.0, 0.22, 0.46]) {
        b.addBox(cx, 0.44, cz, 0.048, 0.74, 0.048, COL_STEEL_DARK, 1);
      }
    }

    // Full-height wrap-around reflective panoramic glass curtain walls (y = 0.34..0.78)
    b.addBox(-0.465, 0.56, 0, 0.025, 0.44, 0.90, COL_GLASS_DARK, 2);
    b.addBox(0.465, 0.56, 0, 0.025, 0.44, 0.90, COL_GLASS_DARK, 2);
    // Fine vertical brushed-steel mullions & horizontal transom bars on curtain walls
    for (const side of [-0.48, 0.48]) {
      for (let m = -3; m <= 3; m += 1) {
        b.addBox(side, 0.56, m * 0.13, 0.018, 0.45, 0.016, COL_STEEL, 1);
      }
      b.addBox(side, 0.50, 0, 0.020, 0.018, 0.91, COL_STEEL, 1);
      b.addBox(side, 0.66, 0, 0.020, 0.018, 0.91, COL_STEEL, 1);
    }

    // Warm alpine cedar timber control vestibule box protruding on right facade (x = 0.50)
    b.addBox(0.50, 0.28, 0.18, 0.18, 0.42, 0.28, COL_TIMBER, 0);
    // Corner wrap-around glass window on timber vestibule
    b.addBox(0.585, 0.34, 0.24, 0.02, 0.18, 0.16, COL_GLASS_DARK, 2);
    b.addBox(0.53, 0.34, 0.32, 0.11, 0.18, 0.02, COL_GLASS_DARK, 2);
    // Overhanging dark roof eave on control vestibule
    b.addBox(0.515, 0.505, 0.18, 0.24, 0.032, 0.34, COL_ROOF_STEEL, 1);
    b.addBox(0.515, 0.528, 0.18, 0.25, 0.018, 0.35, COL_SNOW_SUN, 0);

    // Open cable portal bays at front & back with recessed dark tunnel framing & warm amber posts
    for (const zf of [-0.46, 0.46]) {
      const zOut = zf > 0 ? zf + 0.025 : zf - 0.025;
      // Side structural piers flanking cable bay
      b.addBox(-0.36, 0.44, zf, 0.20, 0.74, 0.06, COL_WALL, 0);
      b.addBox(0.36, 0.44, zf, 0.20, 0.74, 0.06, COL_WALL, 0);
      // Warm amber vertical entry accent posts
      b.addBox(-0.245, 0.41, zOut, 0.03, 0.68, 0.035, COL_ACCENT_AMBER, 1);
      b.addBox(0.245, 0.41, zOut, 0.03, 0.68, 0.035, COL_ACCENT_AMBER, 1);
      // Portal header lintel beam
      b.addBox(0, 0.75, zf, 0.56, 0.08, 0.075, COL_STEEL_DARK, 1);
      // Recessed dark rubberized portal backdrop shadow band
      b.addBox(0, 0.69, zf * 0.96, 0.46, 0.12, 0.03, COL_RUBBER, 0);
    }

    // Interior overhead twin steel guide beams at y = 0.72 & visible metallic drive bullwheel
    b.addBox(-0.20, 0.72, 0, 0.045, 0.065, 1.02, COL_STEEL, 1);
    b.addBox(0.20, 0.72, 0, 0.045, 0.065, 1.02, COL_STEEL, 1);
    b.addCylinder(
      new THREE.Vector3(0, 0.62, -0.08),
      new THREE.Vector3(0, 0.68, -0.08),
      0.24,
      0.24,
      16,
      COL_STEEL,
      1,
    );
    b.addCylinder(
      new THREE.Vector3(0, 0.58, -0.08),
      new THREE.Vector3(0, 0.72, -0.08),
      0.08,
      0.08,
      10,
      COL_STEEL_DARK,
      1,
    );

    // Architectural sloped standing-seam dark slate-blue metal roof with deep cantilevered eaves
    b.addBox(0, 0.79, 0, 1.18, 0.045, 1.16, COL_STEEL_DARK, 1);
    // Low-pitch architectural shed/sloped roof deck (slightly tilted across X)
    const roofTiltZ = -0.095;
    b.addBox(0, 0.855, 0, 1.24, 0.06, 1.22, COL_ROOF_STEEL, 1, 0, 0, roofTiltZ);
    // Standing-seam roof ribs running along X
    for (let r = -5; r <= 5; r += 1) {
      b.addBox(0, 0.888, r * 0.105, 1.23, 0.022, 0.016, COL_STEEL_DARK, 1, 0, 0, roofTiltZ);
    }
    // Two recessed reflective glass skylights embedded in roof plane
    for (const sz of [-0.24, 0.24]) {
      b.addBox(-0.08, 0.892, sz, 0.34, 0.028, 0.20, COL_STEEL_DARK, 1, 0, 0, roofTiltZ);
      b.addBox(-0.08, 0.902, sz, 0.29, 0.020, 0.15, COL_SKYLIGHT, 2, 0, 0, roofTiltZ);
    }
    // Snow-white upper roof cap strips flanking skylights
    b.addBox(0.32, 0.865, 0, 0.42, 0.028, 1.16, COL_SNOW_SUN, 0, 0, 0, roofTiltZ);
    b.addBox(-0.42, 0.935, 0, 0.30, 0.028, 1.16, COL_SNOW_SUN, 0, 0, 0, roofTiltZ);
    b.addBox(-0.08, 0.900, 0, 0.36, 0.026, 0.20, COL_SNOW_SUN, 0, 0, 0, roofTiltZ);
  } else {
    // High-detail Modern Open Chairlift Drive Terminal
    // Deep concrete foundation plinth (y = -1.0..0.0)
    b.addBox(0, -0.50, 0, 1.06, 1.0, 1.06, COL_CONCRETE, 0);
    // Snow-white boarding deck slab
    b.addBox(0, 0.03, 0, 1.10, 0.06, 1.10, COL_SNOW_SUN, 0);
    // Loading lane guide strip & amber safety bollards
    b.addBox(0, 0.064, 0.14, 0.42, 0.012, 0.72, COL_STEEL_DARK, 1);
    for (const bx of [-0.24, 0.24]) {
      for (const bz of [0.18, 0.46]) {
        b.addCylinder(
          new THREE.Vector3(bx, 0.06, bz),
          new THREE.Vector3(bx, 0.20, bz),
          0.022,
          0.022,
          8,
          COL_ACCENT_AMBER,
          1,
        );
      }
    }

    // Heavy twin inclined steel support columns with concrete base collars
    for (const sx of [-0.26, 0.26]) {
      b.addBox(sx, 0.10, -0.20, 0.16, 0.12, 0.16, COL_CONCRETE, 0);
      b.addCylinder(
        new THREE.Vector3(sx, 0.14, -0.20),
        new THREE.Vector3(sx * 0.92, 0.72, -0.04),
        0.055,
        0.068,
        10,
        COL_STEEL_DARK,
        1,
      );
    }

    // Visible spoked metallic bullwheel at y = 0.65..0.71 underneath the canopy
    b.addCylinder(
      new THREE.Vector3(0, 0.65, -0.02),
      new THREE.Vector3(0, 0.71, -0.02),
      0.34,
      0.34,
      18,
      COL_STEEL,
      1,
    );
    b.addCylinder(
      new THREE.Vector3(0, 0.64, -0.02),
      new THREE.Vector3(0, 0.72, -0.02),
      0.26,
      0.26,
      16,
      COL_RUBBER,
      0,
    );
    b.addCylinder(
      new THREE.Vector3(0, 0.62, -0.02),
      new THREE.Vector3(0, 0.74, -0.02),
      0.095,
      0.095,
      10,
      COL_STEEL_DARK,
      1,
    );
    for (let s = 0; s < 6; s += 1) {
      const ang = (s / 6) * Math.PI * 2;
      b.addBox(
        Math.cos(ang) * 0.17,
        0.68,
        -0.02 + Math.sin(ang) * 0.17,
        0.24,
        0.03,
        0.035,
        COL_STEEL,
        1,
        0,
        -ang,
        0,
      );
    }

    // Sleek aerodynamic cantilevered machinery canopy
    // Dark-navy/slate core housing
    b.addBox(0, 0.84, -0.04, 0.84, 0.24, 0.96, COL_NAVY, 1);
    // Chamfered nose & tail cowlings
    b.addBox(0, 0.83, 0.45, 0.78, 0.18, 0.12, COL_ROOF_STEEL, 1, 0.18, 0, 0);
    b.addBox(0, 0.83, -0.53, 0.78, 0.18, 0.12, COL_ROOF_STEEL, 1, -0.18, 0, 0);
    // Brushed-steel side accent bands
    for (const sx of [-0.428, 0.428]) {
      b.addBox(sx, 0.84, -0.04, 0.02, 0.07, 0.90, COL_STEEL, 1);
    }
    // Warm amber underside work-light trim strip
    b.addBox(0, 0.715, 0.16, 0.68, 0.018, 0.04, COL_ACCENT_AMBER, 0);
    // Snow-white top cap
    b.addBox(0, 0.975, -0.04, 0.86, 0.055, 1.00, COL_SNOW_SUN, 0);

    // Detailed alpine lift-attendant control booth on the right side
    // Warm timber lower cladding
    b.addBox(0.39, 0.20, 0.28, 0.24, 0.28, 0.28, COL_TIMBER, 0);
    // Wrap-around reflective glass windows
    b.addBox(0.39, 0.44, 0.28, 0.23, 0.22, 0.27, COL_GLASS_DARK, 2);
    // Steel corner mullions
    for (const mx of [0.275, 0.505]) {
      for (const mz of [0.145, 0.415]) {
        b.addBox(mx, 0.44, mz, 0.022, 0.23, 0.022, COL_STEEL_DARK, 1);
      }
    }
    // Pitched overhanging snow roof + amber safety beacon
    b.addBox(0.39, 0.565, 0.28, 0.30, 0.03, 0.34, COL_ROOF_STEEL, 1, 0, 0, -0.10);
    b.addBox(0.39, 0.59, 0.28, 0.31, 0.03, 0.35, COL_SNOW_SUN, 0, 0, 0, -0.10);
    b.addCylinder(
      new THREE.Vector3(0.47, 0.60, 0.36),
      new THREE.Vector3(0.47, 0.65, 0.36),
      0.022,
      0.025,
      8,
      COL_ACCENT_AMBER,
      0,
    );
  }

  return b.build();
}

export type CarrierArchetype =
  | { kind: 'gondola'; seats: number }
  | { kind: 'cable_car'; seats: number }
  | { kind: 'chair'; seats: number; hood: boolean }
  | { kind: 'surface' };

export function buildCarrierGeometry(archetype: CarrierArchetype): THREE.BufferGeometry {
  const b = new LiftMeshBuilder();

  if (archetype.kind === 'gondola') {
    const scaleW = archetype.seats >= 10 ? 1.12 : archetype.seats <= 6 ? 0.90 : 1.0;
    const w = 2.05 * scaleW;
    const d = 2.30 * scaleW;

    // Spring-loaded detachable cable grip clamp
    b.addBox(0, 0.04, 0, 0.34, 0.24, 0.76, COL_STEEL_DARK, 1);
    b.addBox(0, 0.14, 0, 0.22, 0.14, 0.44, COL_STEEL, 1);
    // Curved swan-neck steel hanger arm
    b.addTubePath(
      [
        [0, -0.04, 0],
        [0.42, -0.34, 0],
        [0.46, -1.16, 0],
        [0, -1.56, 0],
      ],
      0.085,
      8,
      COL_STEEL,
      1,
    );
    // Roof damper bracket
    b.addBox(0, -1.56, 0, 0.60, 0.16, 0.72, COL_STEEL_DARK, 1);

    // Stacked 8-sided chamfered aerodynamic cabin body
    // Metallic silver-white roof shell
    b.addOctagonFrustum(w * 0.94, d * 0.94, -1.85, 0.27, 0.88, 0.88, COL_WALL, 1);
    // Tall wrap-around reflective panoramic glass cabin
    b.addOctagonFrustum(w, d, -3.30, 1.45, 0.94, 0.94, COL_GLASS_DARK, 2);
    // Sleek alpine crimson-red metallic lower hull
    b.addOctagonFrustum(w * 0.94, d * 0.94, -4.05, 0.75, 1.06, 1.06, COL_GONDOLA_RED, 1);
    // Lower dark rubberized bumper
    b.addOctagonFrustum(w * 0.88, d * 0.88, -4.25, 0.20, 1.07, 1.07, COL_RUBBER, 0);

    // Vertical dark window mullions & central door frames on all 4 faces
    for (const zSign of [-1, 1]) {
      for (const mx of [-0.30, 0.30]) {
        b.addBox(mx * w, -2.58, zSign * d * 0.49, 0.055, 1.42, 0.06, COL_STEEL_DARK, 1);
      }
      b.addBox(0, -2.58, zSign * d * 0.50, 0.04, 1.42, 0.05, COL_RUBBER, 0);
    }
    for (const xSign of [-1, 1]) {
      for (const mz of [-0.28, 0.28]) {
        b.addBox(xSign * w * 0.49, -2.58, mz * d, 0.06, 1.42, 0.055, COL_STEEL_DARK, 1);
      }
      // Exterior ski/snowboard side racks
      b.addBox(xSign * (w * 0.53), -3.52, 0, 0.14, 0.62, 0.56, COL_STEEL, 1);
    }
    return b.build();
  }

  if (archetype.kind === 'cable_car') {
    const w = 3.6;
    const d = 7.4;

    // Heavy overhead multi-wheel track-rope carriage bogie
    b.addBox(0, 0.18, 0, 0.62, 0.36, 4.4, COL_STEEL_DARK, 1);
    for (let i = 0; i < 4; i += 1) {
      const wz = -1.7 + (i / 3) * 3.4;
      b.addCylinder(
        new THREE.Vector3(-0.34, 0.04, wz),
        new THREE.Vector3(0.34, 0.04, wz),
        0.28,
        0.28,
        10,
        COL_STEEL,
        1,
      );
    }
    // Tall twin-strut steel suspension hanger truss
    for (const zs of [-1.25, 1.25]) {
      b.addTubePath(
        [
          [0, 0.0, zs * 0.55],
          [0, -3.2, zs],
        ],
        0.13,
        8,
        COL_STEEL,
        1,
      );
      b.addTubePath(
        [
          [0, -0.4, zs * 0.9],
          [0, -2.2, zs * 0.25],
        ],
        0.09,
        6,
        COL_STEEL_DARK,
        1,
      );
    }
    b.addBox(0, -3.22, 0, 1.6, 0.22, 3.2, COL_STEEL_DARK, 1);

    // Long panoramic chamfered bus-style cabin
    // Roof equipment rail & snow cap
    b.addBox(0, -3.40, 0, w * 0.88, 0.22, d * 0.92, COL_SNOW_SUN, 0);
    b.addBox(0, -3.56, 0, w * 0.96, 0.16, d * 0.98, COL_STEEL, 1);
    // Tall reflective panoramic window tier
    b.addOctagonFrustum(w, d, -5.12, 1.50, 0.97, 0.98, COL_GLASS_DARK, 2);
    // Crisp alpine white & navy livery lower body
    b.addOctagonFrustum(w * 0.98, d * 0.98, -5.64, 0.52, 1.02, 1.02, COL_WALL, 0);
    b.addOctagonFrustum(w * 0.94, d * 0.94, -6.10, 0.46, 1.04, 1.04, COL_NAVY, 1);
    // Dark undercarriage
    b.addBox(0, -6.22, 0, w * 0.82, 0.26, d * 0.88, COL_RUBBER, 0);

    // 5 slim window mullions per side
    for (const xSign of [-1, 1]) {
      for (let m = -2; m <= 2; m += 1) {
        b.addBox(xSign * (w * 0.495), -4.38, m * 1.18, 0.08, 1.52, 0.08, COL_STEEL_DARK, 1);
      }
    }
    for (const zSign of [-1, 1]) {
      for (const mx of [-0.92, 0.92]) {
        b.addBox(mx, -4.38, zSign * (d * 0.495), 0.08, 1.52, 0.08, COL_STEEL_DARK, 1);
      }
    }
    return b.build();
  }

  if (archetype.kind === 'surface') {
    // Spring reel drum + pull stem + inverted T-bar
    b.addCylinder(
      new THREE.Vector3(-0.14, 0.0, 0),
      new THREE.Vector3(0.14, 0.0, 0),
      0.24,
      0.24,
      10,
      COL_STEEL_DARK,
      1,
    );
    b.addCylinder(
      new THREE.Vector3(0, -0.2, 0),
      new THREE.Vector3(0, -2.5, 0),
      0.045,
      0.045,
      6,
      COL_STEEL,
      1,
    );
    b.addBox(0, -2.52, 0, 1.35, 0.14, 0.16, COL_RUBBER, 0);
    return b.build();
  }

  // Distinct Chairlift (1 / 2 / 3 / 4 / 6 / 8 seats, open vs hooded bubble)
  const seats = Math.max(1, Math.min(8, Math.round(archetype.seats)));
  const seatW = seats * 0.56 + 0.18;

  // Grip clamp
  b.addBox(0, 0.03, 0, 0.24, 0.20, 0.52, COL_STEEL_DARK, 1);
  // Curved tubular steel hanger arm (heavier twin brace for 6/8-seater)
  b.addTubePath(
    [
      [0, -0.02, 0],
      [0.32, -0.34, 0],
      [0.32, -1.32, -0.10],
      [0, -1.86, -0.26],
      [0, -2.42, -0.30],
    ],
    seats >= 6 ? 0.088 : 0.068,
    8,
    COL_STEEL,
    1,
  );
  if (seats >= 6) {
    b.addTubePath(
      [
        [0, -1.86, -0.26],
        [-seatW * 0.26, -2.42, -0.30],
      ],
      0.065,
      6,
      COL_STEEL,
      1,
    );
    b.addTubePath(
      [
        [0, -1.86, -0.26],
        [seatW * 0.26, -2.42, -0.30],
      ],
      0.065,
      6,
      COL_STEEL,
      1,
    );
  }

  // Horizontal seat frame bar & backrest support beam
  b.addBox(0, -3.02, -0.08, seatW, 0.11, 0.62, COL_STEEL_DARK, 1);
  b.addBox(0, -2.56, -0.34, seatW, 0.10, 0.10, COL_STEEL_DARK, 1);
  for (const sx of [-seatW * 0.44, seatW * 0.44]) {
    b.addBox(sx, -2.78, -0.26, 0.07, 0.58, 0.26, COL_STEEL, 1);
  }

  // N distinct individual padded seat cushions & backrest pads (countable per seat!)
  const slotW = (seatW - 0.14) / seats;
  for (let i = 0; i < seats; i += 1) {
    const cx = -seatW * 0.5 + 0.07 + slotW * (i + 0.5);
    const padW = slotW - 0.065;
    // Seat cushion
    b.addBox(cx, -2.93, 0.02, padW, 0.13, 0.54, COL_SEAT_PAD, 0);
    // Tilted backrest cushion
    b.addBox(cx, -2.52, -0.28, padW, 0.66, 0.12, COL_SEAT_PAD, 0, -0.14, 0, 0);
    // Individual vertical footrest stem
    b.addCylinder(
      new THREE.Vector3(cx, -2.98, 0.26),
      new THREE.Vector3(cx, -3.52, 0.34),
      0.022,
      0.022,
      5,
      COL_STEEL,
      1,
    );
    b.addBox(cx, -3.52, 0.38, Math.min(0.24, padW * 0.48), 0.03, 0.14, COL_STEEL_DARK, 1);
  }

  // Overhead tubular safety restraint bar
  b.addTubePath(
    [
      [-seatW * 0.46, -2.30, -0.22],
      [-seatW * 0.46, -2.34, 0.28],
      [seatW * 0.46, -2.34, 0.28],
      [seatW * 0.46, -2.30, -0.22],
    ],
    0.032,
    6,
    COL_STEEL,
    1,
  );

  // Curved reflective blue-tinted bubble hood dome when hooded
  if (archetype.hood) {
    const hoodW = seatW + 0.06;
    const segments: ReadonlyArray<{ y: number; z: number; h: number; d: number; rx: number }> = [
      { y: -1.96, z: -0.14, h: 0.12, d: 0.58, rx: 0.22 },
      { y: -2.02, z: 0.22, h: 0.12, d: 0.46, rx: 0.62 },
      { y: -2.26, z: 0.46, h: 0.12, d: 0.44, rx: 1.08 },
      { y: -2.62, z: 0.52, h: 0.12, d: 0.38, rx: 1.44 },
    ];
    for (const seg of segments) {
      b.addBox(0, seg.y, seg.z, hoodW, seg.h, seg.d, COL_HOOD_GLASS, 2, seg.rx, 0, 0);
    }
    // Side steel pivot arms
    for (const sx of [-hoodW * 0.5, hoodW * 0.5]) {
      b.addBox(sx, -2.28, -0.02, 0.045, 0.66, 0.56, COL_STEEL_DARK, 1);
    }
  }

  return b.build();
}
