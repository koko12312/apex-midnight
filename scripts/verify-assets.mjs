import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const REQUIRED_GLBS = [
  'public/assets/cars/miata.glb',
  'public/assets/cars/e30_m3.glb',
  'public/assets/cars/s15.glb',
  'public/assets/cars/porsche_930.glb',
  'public/assets/cars/skyline_r34.glb',
  'public/assets/cars/porsche_992.glb',
  'public/assets/cars/ferrari_458.glb',
  'public/assets/cars/centenario.glb',
  'public/assets/cars/mclaren_p1.glb'
];

const REQUIRED_TEXTURES = [
  'public/assets/hdri/shanghai_bund_1k.hdr',
  'public/assets/hdri/golden_bay_1k.hdr',
  'public/assets/textures/asphalt_02_diff.jpg',
  'public/assets/textures/asphalt_02_nor.jpg',
  'public/assets/textures/asphalt_02_rough.jpg',
  'public/assets/textures/asphalt_track_diff.jpg',
  'public/assets/textures/asphalt_track_nor.jpg',
  'public/assets/textures/asphalt_track_rough.jpg',
  'public/assets/textures/concrete_wall_diff.jpg',
  'public/assets/textures/concrete_wall_nor.jpg',
  'public/assets/textures/concrete_wall_rough.jpg',
  'public/assets/textures/brick_pavement_diff.jpg',
  'public/assets/textures/brick_pavement_nor.jpg',
  'public/assets/textures/brick_pavement_rough.jpg'
];

let failed = false;
let totalBytes = 0;

for (const rel of REQUIRED_GLBS) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    console.error(`[FAIL] Missing GLB: ${rel}`);
    failed = true;
    continue;
  }
  const buf = fs.readFileSync(abs);
  totalBytes += buf.length;
  const magic = buf.length >= 4 ? buf.readUInt32LE(0) : 0;
  if (magic !== 0x46546c67) {
    console.error(`[FAIL] Invalid glTF magic in ${rel}`);
    failed = true;
  } else {
    console.log(`[PASS] ${rel} (${(buf.length / 1024).toFixed(1)} KB)`);
  }
}

for (const rel of REQUIRED_TEXTURES) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs) || fs.statSync(abs).size < 4096) {
    console.error(`[FAIL] Missing or empty asset: ${rel}`);
    failed = true;
  } else {
    const sz = fs.statSync(abs).size;
    totalBytes += sz;
    console.log(`[PASS] ${rel} (${(sz / 1024).toFixed(1)} KB)`);
  }
}

const mapPath = path.join(ROOT, 'public/assets/map/miami_osm.json');
if (!fs.existsSync(mapPath)) {
  console.error('[FAIL] Missing public/assets/map/miami_osm.json');
  failed = true;
} else {
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const sz = fs.statSync(mapPath).size;
  totalBytes += sz;
  if (!Array.isArray(map.buildings) || map.buildings.length < 100) {
    console.error(`[FAIL] miami_osm.json has too few buildings: ${map.buildings?.length ?? 0}`);
    failed = true;
  } else {
    console.log(
      `[PASS] public/assets/map/miami_osm.json (${map.buildings.length} real buildings, ${map.roads?.length ?? 0} roads, ${(sz / 1024).toFixed(1)} KB)`
    );
  }
}

console.log(`\nTotal verified real-world asset payload: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);
if (failed) process.exit(1);
