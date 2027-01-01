export interface HeightGrid {
  data: Uint16Array;
  width: number;
  height: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  scaleToMeters: number;
}

function sampleGridBilinear(grid: HeightGrid, x: number, z: number): number | null {
  if (
    !(x >= grid.minX && x <= grid.maxX && z >= grid.minZ && z <= grid.maxZ) ||
    grid.width < 2 ||
    grid.height < 2 ||
    grid.maxX <= grid.minX ||
    grid.maxZ <= grid.minZ
  ) {
    return null;
  }
  const fx = ((x - grid.minX) / (grid.maxX - grid.minX)) * (grid.width - 1);
  const fz = ((z - grid.minZ) / (grid.maxZ - grid.minZ)) * (grid.height - 1);

  const c0 = Math.min(grid.width - 2, Math.max(0, Math.floor(fx)));
  const r0 = Math.min(grid.height - 2, Math.max(0, Math.floor(fz)));
  const tx = fx - c0;
  const tz = fz - r0;

  const w = grid.width;
  const h00 = grid.data[r0 * w + c0];
  const h10 = grid.data[r0 * w + (c0 + 1)];
  const h01 = grid.data[(r0 + 1) * w + c0];
  const h11 = grid.data[(r0 + 1) * w + (c0 + 1)];

  const top = h00 + (h10 - h00) * tx;
  const bot = h01 + (h11 - h01) * tx;
  return (top + (bot - top) * tz) * grid.scaleToMeters;
}

export class TerrainHeightSampler {
  readonly near: HeightGrid;
  readonly far: HeightGrid;
  readonly peak: HeightGrid | null;

  constructor(near: HeightGrid, far: HeightGrid, peak: HeightGrid | null = null) {
    this.near = near;
    this.far = far;
    this.peak = peak;
  }

  sampleHeight(x: number, z: number): number {
    const hNear = sampleGridBilinear(this.near, x, z);
    if (hNear !== null) return hNear;

    if (this.peak) {
      const hPeak = sampleGridBilinear(this.peak, x, z);
      if (hPeak !== null) return hPeak;
    }

    const hFar = sampleGridBilinear(this.far, x, z);
    return hFar !== null ? hFar : 0;
  }

  sampleSlopeDeg(x: number, z: number, stepM = 8): number {
    const hL = this.sampleHeight(x - stepM, z);
    const hR = this.sampleHeight(x + stepM, z);
    const hD = this.sampleHeight(x, z - stepM);
    const hU = this.sampleHeight(x, z + stepM);
    const dhdx = (hR - hL) / (2 * stepM);
    const dhdz = (hU - hD) / (2 * stepM);
    return (Math.atan(Math.hypot(dhdx, dhdz)) * 180) / Math.PI;
  }

  isInsideNear(x: number, z: number): boolean {
    return x >= this.near.minX && x <= this.near.maxX && z >= this.near.minZ && z <= this.near.maxZ;
  }
}

export async function loadUint16HeightGrid(
  url: string,
  width: number,
  height: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  scaleToMeters = 0.1,
): Promise<HeightGrid> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch heightmap ${url}: HTTP ${resp.status}`);
  }
  const buf = await resp.arrayBuffer();
  const expected = width * height * 2;
  if (buf.byteLength !== expected) {
    throw new Error(`Unexpected heightmap size for ${url}: got ${buf.byteLength}, expected ${expected}`);
  }
  return {
    data: new Uint16Array(buf),
    width,
    height,
    minX,
    maxX,
    minZ,
    maxZ,
    scaleToMeters,
  };
}
