import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CAR_ASSETS = [
  {
    id: 'miata',
    file: 'public/assets/cars/miata.glb',
    url: 'https://raw.githubusercontent.com/ZenasEC/MX5-Miata/main/public/models/miata.glb'
  },
  {
    id: 'e30_m3',
    file: 'public/assets/cars/e30_m3.glb',
    url: 'https://raw.githubusercontent.com/ahnuchen/auto-atlas/master/public/models/free_bmw_m3_e30.glb'
  },
  {
    id: 's15',
    file: 'public/assets/cars/s15.glb',
    url: 'https://raw.githubusercontent.com/hunghdvn/car-racing/main/public/models/s15.glb'
  },
  {
    id: 'porsche_930',
    file: 'public/assets/cars/porsche_930.glb',
    url: 'https://raw.githubusercontent.com/hunghdvn/car-racing/main/public/models/930.glb'
  },
  {
    id: 'skyline_r34',
    file: 'public/assets/cars/skyline_r34.glb',
    url: 'https://raw.githubusercontent.com/hunghdvn/car-racing/main/public/models/r34.glb'
  },
  {
    id: 'porsche_992',
    file: 'public/assets/cars/porsche_992.glb',
    url: 'https://raw.githubusercontent.com/hunghdvn/car-racing/main/public/models/carrera.glb'
  },
  {
    id: 'ferrari_458',
    file: 'public/assets/cars/ferrari_458.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/ferrari.glb'
  },
  {
    id: 'centenario',
    file: 'public/assets/cars/centenario.glb',
    url: 'https://raw.githubusercontent.com/hunghdvn/car-racing/main/public/models/centenario.glb'
  },
  {
    id: 'mclaren_p1',
    file: 'public/assets/cars/mclaren_p1.glb',
    url: 'https://raw.githubusercontent.com/akshaygadadharan/apex-loop-racing/main/public/models/mclaren_p1.glb'
  }
];

const POLYHAVEN_ASSETS = [
  {
    file: 'public/assets/hdri/shanghai_bund_1k.hdr',
    url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/shanghai_bund_1k.hdr'
  },
  {
    file: 'public/assets/hdri/golden_bay_1k.hdr',
    url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/golden_bay_1k.hdr'
  },
  {
    file: 'public/assets/textures/asphalt_02_diff.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg'
  },
  {
    file: 'public/assets/textures/asphalt_02_nor.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_nor_gl_1k.jpg'
  },
  {
    file: 'public/assets/textures/asphalt_02_rough.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_rough_1k.jpg'
  },
  {
    file: 'public/assets/textures/asphalt_track_diff.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_track/asphalt_track_diff_1k.jpg'
  },
  {
    file: 'public/assets/textures/asphalt_track_nor.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_track/asphalt_track_nor_gl_1k.jpg'
  },
  {
    file: 'public/assets/textures/asphalt_track_rough.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_track/asphalt_track_rough_1k.jpg'
  },
  {
    file: 'public/assets/textures/concrete_wall_diff.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_wall_006/concrete_wall_006_diff_1k.jpg'
  },
  {
    file: 'public/assets/textures/concrete_wall_nor.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_wall_006/concrete_wall_006_nor_gl_1k.jpg'
  },
  {
    file: 'public/assets/textures/concrete_wall_rough.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_wall_006/concrete_wall_006_rough_1k.jpg'
  },
  {
    file: 'public/assets/textures/brick_pavement_diff.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brick_pavement_02/brick_pavement_02_diff_1k.jpg'
  },
  {
    file: 'public/assets/textures/brick_pavement_nor.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brick_pavement_02/brick_pavement_02_nor_gl_1k.jpg'
  },
  {
    file: 'public/assets/textures/brick_pavement_rough.jpg',
    url: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brick_pavement_02/brick_pavement_02_rough_1k.jpg'
  }
];

async function downloadFile(url, relPath, expectGlb = false) {
  const absPath = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  if (fs.existsSync(absPath) && fs.statSync(absPath).size > 2048) {
    const buf = fs.readFileSync(absPath);
    if (!expectGlb || buf.readUInt32LE(0) === 0x46546c67) {
      console.log(`[SKIP] ${relPath} (${(buf.length / 1024).toFixed(1)} KB)`);
      return;
    }
  }
  const res = await fetch(url, {
    headers: { 'User-Agent': 'ApexMidnightAssetFetcher/2.0' }
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const arr = await res.arrayBuffer();
  const buf = Buffer.from(arr);
  if (expectGlb && (buf.length < 1024 || buf.readUInt32LE(0) !== 0x46546c67)) {
    throw new Error(`Invalid GLB header in ${url} (${buf.length} bytes)`);
  }
  fs.writeFileSync(absPath, buf);
  console.log(`[OK]   ${relPath} (${(buf.length / 1024).toFixed(1)} KB)`);
}

function parseHeightMeters(tags) {
  if (!tags) return 18;
  if (tags.height) {
    const raw = String(tags.height).trim().toLowerCase();
    const num = parseFloat(raw);
    if (!Number.isNaN(num) && num > 2) {
      return raw.includes('ft') ? num * 0.3048 : num;
    }
  }
  if (tags['building:levels']) {
    const lvls = parseFloat(String(tags['building:levels']));
    if (!Number.isNaN(lvls) && lvls >= 1) {
      return Math.min(240, lvls * 3.7);
    }
  }
  const bType = String(tags.building || '').toLowerCase();
  if (bType === 'commercial' || bType === 'office' || bType === 'hotel') return 42;
  if (bType === 'apartments' || bType === 'residential') return 28;
  return 16;
}

function classifyArchetype(tags, height) {
  const mat = String(tags['building:material'] || '').toLowerCase();
  const bType = String(tags.building || '').toLowerCase();
  if (mat.includes('glass') || height >= 55) return 'glass_tower';
  if (bType === 'hotel' || bType === 'commercial' || bType === 'retail') return 'neon_commercial';
  if (bType === 'apartments' || bType === 'residential') return 'waterfront_condo';
  return 'concrete_midrise';
}

async function fetchMiamiOSM() {
  const outRel = 'public/assets/map/miami_osm.json';
  const outAbs = path.join(ROOT, outRel);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  if (fs.existsSync(outAbs) && fs.statSync(outAbs).size > 20000) {
    console.log(`[SKIP] ${outRel} already exists`);
    return;
  }

  // Downtown Miami / Biscayne Blvd / Brickell / Bayfront Park
  const lat0 = 25.7742;
  const lon0 = -80.1902;
  const bbox = '25.7645,-80.1965,25.7845,-80.1845';
  const query = `[out:json][timeout:30];(way["building"](${bbox});way["highway"~"motorway|trunk|primary|secondary"](${bbox}););out body;>;out skel qt;`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
  ];

  let osmData = null;
  for (const ep of endpoints) {
    try {
      console.log(`[OSM]  Querying ${ep} for Downtown Miami / Biscayne Bay...`);
      const res = await fetch(ep, {
        method: 'POST',
        headers: {
          'User-Agent': 'ApexMidnightOSM/2.0',
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: '*/*'
        },
        body: 'data=' + encodeURIComponent(query)
      });
      if (!res.ok) {
        console.warn(`[OSM]  ${ep} returned HTTP ${res.status}`);
        continue;
      }
      osmData = await res.json();
      if (osmData && Array.isArray(osmData.elements) && osmData.elements.length > 100) {
        break;
      }
    } catch (err) {
      console.warn(`[OSM]  ${ep} failed: ${err.message}`);
    }
  }

  if (!osmData || !Array.isArray(osmData.elements)) {
    throw new Error('Failed to fetch Downtown Miami OSM data from Overpass API');
  }

  const nodeMap = new Map();
  const cosLat = Math.cos((lat0 * Math.PI) / 180);
  const project = (lat, lon) => [
    Number(((lon - lon0) * cosLat * 111320).toFixed(1)),
    Number((-(lat - lat0) * 110540).toFixed(1))
  ];

  for (const el of osmData.elements) {
    if (el.type === 'node') {
      nodeMap.set(el.id, project(el.lat, el.lon));
    }
  }

  const buildings = [];
  const roads = [];

  for (const el of osmData.elements) {
    if (el.type !== 'way' || !Array.isArray(el.nodes) || el.nodes.length < 3) continue;
    const tags = el.tags || {};

    if (tags.building) {
      const pts = [];
      for (const nid of el.nodes) {
        const p = nodeMap.get(nid);
        if (p) pts.push(p);
      }
      if (pts.length < 4) continue;
      // Drop closing duplicate
      if (
        pts[0][0] === pts[pts.length - 1][0] &&
        pts[0][1] === pts[pts.length - 1][1]
      ) {
        pts.pop();
      }
      if (pts.length < 3 || pts.length > 40) continue;

      let cx = 0;
      let cz = 0;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [x, z] of pts) {
        cx += x;
        cz += z;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      cx /= pts.length;
      cz /= pts.length;
      const w = maxX - minX;
      const d = maxZ - minZ;
      if (w < 5 || d < 5 || w > 240 || d > 240) continue;

      const h = Number(parseHeightMeters(tags).toFixed(1));
      buildings.push({
        cx: Number(cx.toFixed(1)),
        cz: Number(cz.toFixed(1)),
        h,
        arch: classifyArchetype(tags, h),
        pts
      });
    } else if (tags.highway) {
      const pts = [];
      for (const nid of el.nodes) {
        const p = nodeMap.get(nid);
        if (p) pts.push(p);
      }
      if (pts.length >= 2) {
        roads.push({
          name: tags.name || '',
          highway: tags.highway,
          pts
        });
      }
    }
  }

  const payload = {
    city: 'Downtown Miami / Biscayne Bay, FL',
    source: 'OpenStreetMap (Overpass API) — © OpenStreetMap contributors (ODbL)',
    origin: { lat: lat0, lon: lon0 },
    buildingCount: buildings.length,
    roadCount: roads.length,
    buildings,
    roads
  };

  fs.writeFileSync(outAbs, JSON.stringify(payload));
  console.log(
    `[OK]   ${outRel} — ${buildings.length} real Miami buildings, ${roads.length} arterial roads (${(
      fs.statSync(outAbs).size / 1024
    ).toFixed(1)} KB)`
  );
}

async function main() {
  console.log('=== Downloading 9 Real-Life .GLB Car Models ===');
  for (const car of CAR_ASSETS) {
    await downloadFile(car.url, car.file, true);
  }

  console.log('\n=== Downloading Poly Haven CC0 1K HDRIs & PBR Textures ===');
  for (const ph of POLYHAVEN_ASSETS) {
    await downloadFile(ph.url, ph.file, false);
  }

  console.log('\n=== Fetching Real Downtown Miami OpenStreetMap Data ===');
  await fetchMiamiOSM();

  console.log('\nAll real-world assets downloaded cleanly.');
}

main().catch((err) => {
  console.error('Asset fetch failed:', err);
  process.exit(1);
});
