import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { QualityLevel, TrackSample, VehicleState } from '../types/game';
import { RealCityTextures } from './RealTextures';
import { buildMiamiStreetscape } from './StreetscapeBuilder';
import { Track } from './Track';

export interface OSMBuilding {
  cx: number;
  cz: number;
  h: number;
  arch: 'glass_tower' | 'neon_commercial' | 'waterfront_condo' | 'concrete_midrise';
  pts: [number, number][];
}

export interface OSMMapData {
  city: string;
  source: string;
  buildingCount: number;
  roadCount: number;
  buildings: OSMBuilding[];
  roads: { name: string; highway: string; pts: [number, number][] }[];
}

export interface CityUpdateHandle {
  update(dt: number, elapsedSec: number, playerState: VehicleState | null): void;
  getLampPositions(): readonly { x: number; y: number; z: number }[];
  dispose(): void;
}

interface WetRoadUniforms {
  uTime: { value: number };
  uCarPos: { value: THREE.Vector3 };
  uCarFwd: { value: THREE.Vector3 };
  uBrakeGlow: { value: number };
  uFlameGlow: { value: number };
  uFlameColor: { value: THREE.Color };
}

interface CityResources {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

function trackGeo<T extends THREE.BufferGeometry>(res: CityResources, g: T): T {
  res.geometries.push(g);
  return g;
}

function trackMat<T extends THREE.Material>(res: CityResources, m: T): T {
  res.materials.push(m);
  return m;
}

function trackTex<T extends THREE.Texture>(res: CityResources, t: T): T {
  res.textures.push(t);
  return t;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function toCleanNonIndexed(
  geo: THREE.BufferGeometry,
  includeUv: boolean
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!nonIdx.getAttribute('normal')) {
    nonIdx.computeVertexNormals();
  }
  if (!includeUv && nonIdx.getAttribute('uv')) {
    nonIdx.deleteAttribute('uv');
  }
  return nonIdx;
}

/**
 * Exact 24m x 28m metric architectural UV normalization for both extruded OSM
 * footprints and perimeter filler skyline boxes. Roof faces map to a dark
 * non-windowed parapet strip at (0.02, 0.02).
 */
function normalizeBuildingUVs(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (!pos || !uv) return;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const nx = nrm ? nrm.getX(i) : 0;
    const ny = nrm ? nrm.getY(i) : 0;
    const nz = nrm ? nrm.getZ(i) : 0;

    if (ny > 0.75 || ny < -0.75) {
      uv.setXY(i, 0.02, 0.02);
    } else {
      const horiz = Math.abs(nx) > Math.abs(nz) ? vz : vx;
      uv.setXY(i, horiz / 24.0, vy / 28.0);
    }
  }
  uv.needsUpdate = true;
}

function pointInPolygon(
  x: number,
  z: number,
  pts: readonly [number, number][]
): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];

    const intersect =
      zi > z !== zj > z &&
      x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function rectFitsPolygon(
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  pts: readonly [number, number][]
): boolean {
  return (
    pointInPolygon(cx, cz, pts) &&
    pointInPolygon(cx - halfW, cz - halfD, pts) &&
    pointInPolygon(cx + halfW, cz - halfD, pts) &&
    pointInPolygon(cx + halfW, cz + halfD, pts) &&
    pointInPolygon(cx - halfW, cz + halfD, pts)
  );
}

function createGlowHaloTexture(
  innerRgba: string,
  midRgba: string,
  outerRgba: string
): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.32, midRgba);
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class OSMCityBuilder {
  build(
    track: Track,
    textures: RealCityTextures,
    quality: QualityLevel,
    osmData: OSMMapData | null
  ): THREE.Group {
    const root = new THREE.Group();
    root.name = 'DowntownMiamiOSM';

    const res: CityResources = {
      geometries: [],
      materials: [],
      textures: []
    };

    const lampPositions: { x: number; y: number; z: number }[] = [];
    const timeUniforms: { value: number }[] = [];

    const wetRoadUniforms: WetRoadUniforms = {
      uTime: { value: 0 },
      uCarPos: { value: new THREE.Vector3(0, -100, 0) },
      uCarFwd: { value: new THREE.Vector3(0, 0, -1) },
      uBrakeGlow: { value: 0.42 },
      uFlameGlow: { value: 0.0 },
      uFlameColor: { value: new THREE.Color('#ff6a18') }
    };
    timeUniforms.push(wetRoadUniforms.uTime);

    const samples = track.getSamples();

    // 1. NFS Heat Teal-Emerald Coastal Night Sky Dome
    const sky = this.buildSkyDome(res, timeUniforms);
    root.add(sky);

    // 2. Real Satellite Ground + Animated Dark-Teal Shimmering Biscayne Bay Water
    root.add(this.buildGroundAndBiscayneBay(textures, res, timeUniforms));

    // 3. Custom GLSL Wet-Asphalt Fresnel / Puddle / Live Taillight Reflection Road Ribbon
    root.add(this.buildRoadRibbon(samples, textures, wetRoadUniforms, res));
    root.add(this.buildRoadMarkingsRibbon(samples, textures, res));

    // 4. Real Concrete Curbs, Brick Sidewalks, Textured Concrete Jersey Barriers w/ Amber Reflectors,
    //    and Reflective Yellow/Black Hairpin Chevron Signs (Zero Tron Neon Walls!)
    root.add(this.buildRoadEdgesAndBarriers(samples, textures, res));
    root.add(this.buildRoadUndersideAndPillars(samples, textures, res));

    // 5. Red/White Inner Apex Curbs on High-Curvature Turns
    const curbs = this.buildApexCurbs(samples, textures, res);
    if (curbs) root.add(curbs);

    // 6. Elevated MacArthur Viaduct Concrete Overpass Gallery
    const tunnel = this.buildTunnel(samples, textures, res);
    if (tunnel) root.add(tunnel);

    // 7. Start/Finish Gantry, US Highway Gantries, & NFS Heat Holographic Chevron Checkpoint Arches
    root.add(this.buildStartFinishGantry(samples[0], textures, res));
    root.add(this.buildHighwayGantries(track, textures, res));
    root.add(this.buildCheckpointArches(track, res, timeUniforms));

    // 8. Extruded OSM Downtown Miami Buildings + Metric UV Skyline + Proportional Penthouses
    //    + Blinking Red FAA Aviation Beacons
    root.add(
      this.buildOSMBuildings(track, textures, quality, osmData, res, timeUniforms)
    );

    // 9. Instanced Curved Gooseneck US Streetlights + Billboard Glows + Warm Light Pools
    root.add(this.buildStreetlights(samples, quality, lampPositions, res));

    // 10. Instanced/Merged Traffic Signals + Miami Waterfront Palms
    root.add(this.buildTrafficSignals(track, res));
    root.add(this.buildMiamiPalms(track, quality, res));

    // 11. Miami Streetscape (Gas Stations, Storefronts, Neon Signs, Props)
    const streetscape = buildMiamiStreetscape(track, textures, quality);
    root.add(streetscape.group);

    // Pre-allocated scratch values for zero-GC hot loop updates
    let smoothedBrakeGlow = 0.42;
    let smoothedFlameGlow = 0.0;
    const orangeFlame = new THREE.Color('#ff6818');
    const nitroFlame = new THREE.Color('#c84cff');
    const tempFlame = new THREE.Color();

    const handle: CityUpdateHandle = {
      update(dt: number, elapsedSec: number, playerState: VehicleState | null): void {
        for (let i = 0; i < timeUniforms.length; i++) {
          timeUniforms[i].value = elapsedSec;
        }

        if (!playerState) {
          wetRoadUniforms.uCarPos.value.set(0, -200, 0);
          wetRoadUniforms.uBrakeGlow.value = 0.0;
          wetRoadUniforms.uFlameGlow.value = 0.0;
          return;
        }

        const fwdX = -Math.sin(playerState.yaw);
        const fwdZ = -Math.cos(playerState.yaw);
        wetRoadUniforms.uCarPos.value.set(
          playerState.x,
          playerState.y,
          playerState.z
        );
        wetRoadUniforms.uCarFwd.value.set(fwdX, 0, fwdZ);

        const blend = Math.min(1, dt * 16);
        const targetBrake = playerState.brakeLight ? 1.35 : 0.44;
        smoothedBrakeGlow += (targetBrake - smoothedBrakeGlow) * blend;
        wetRoadUniforms.uBrakeGlow.value = smoothedBrakeGlow;

        const backfireAmt = playerState.backfireTimer > 0
          ? Math.min(1.0, playerState.backfireTimer * 7.0)
          : 0.0;
        const nitroAmt = playerState.nitroActive ? 1.0 : 0.0;
        const targetFlame = Math.max(backfireAmt * 1.25, nitroAmt * 0.95);
        smoothedFlameGlow += (targetFlame - smoothedFlameGlow) * Math.min(1, dt * 22);
        wetRoadUniforms.uFlameGlow.value = smoothedFlameGlow;

        if (nitroAmt > 0.1 && backfireAmt < 0.25) {
          const pulse = 0.35 + 0.35 * Math.sin(elapsedSec * 28.0);
          tempFlame.copy(nitroFlame).lerp(orangeFlame, pulse * 0.45);
          wetRoadUniforms.uFlameColor.value.copy(tempFlame);
        } else {
          wetRoadUniforms.uFlameColor.value.copy(orangeFlame);
        }
      },
      getLampPositions(): readonly { x: number; y: number; z: number }[] {
        return lampPositions;
      },
      dispose(): void {
        streetscape.dispose();
        for (let i = 0; i < res.geometries.length; i++) {
          res.geometries[i].dispose();
        }
        for (let i = 0; i < res.materials.length; i++) {
          res.materials[i].dispose();
        }
        for (let i = 0; i < res.textures.length; i++) {
          res.textures[i].dispose();
        }
        res.geometries.length = 0;
        res.materials.length = 0;
        res.textures.length = 0;
      }
    };

    root.userData.cityHandle = handle;
    return root;
  }

  private buildSkyDome(
    res: CityResources,
    timeUniforms: { value: number }[]
  ): THREE.Mesh {
    const geo = trackGeo(res, new THREE.SphereGeometry(2400, 48, 32));
    const uTime = { value: 0 };
    timeUniforms.push(uTime);

    const mat = trackMat(
      res,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime
        },
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: true,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            vec4 clipPos = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
            gl_Position = vec4(clipPos.xy, clipPos.w * 0.99995, clipPos.w);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec3 vWorldDir;

          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }

          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
              mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.52;
            mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
            for (int i = 0; i < 4; i++) {
              v += a * vnoise(p);
              p = rot * p * 2.04 + vec2(17.1, 31.7);
              a *= 0.5;
            }
            return v;
          }

          void main() {
            vec3 dir = normalize(vWorldDir);
            float h = clamp(dir.y, 0.0, 1.0);

            // Dark moody NFS Heat coastal midnight sky: near-black zenith -> charcoal-teal -> subtle misty horizon
            vec3 zenithCol = vec3(0.008, 0.014, 0.022);
            vec3 midTealCol = vec3(0.020, 0.042, 0.052);
            vec3 horizonCol = vec3(0.036, 0.068, 0.080);

            vec3 col = mix(horizonCol, midTealCol, smoothstep(0.0, 0.28, h));
            col = mix(col, zenithCol, smoothstep(0.18, 0.78, h));

            // Restrained Miami urban sodium glow toward west/downtown (-X / +Z)
            vec2 horizDir = normalize(dir.xz + vec2(1e-5));
            float cityDir = clamp(dot(horizDir, normalize(vec2(-0.78, 0.45))) * 0.5 + 0.5, 0.0, 1.0);
            float horizonBand = exp(-h * 7.2);
            vec3 urbanSodium = vec3(0.072, 0.048, 0.030) * pow(cityDir, 1.9) * horizonBand * 0.55;
            vec3 bayEmerald = vec3(0.014, 0.046, 0.054) * (1.0 - cityDir * 0.6) * horizonBand * 0.38;
            col += urbanSodium + bayEmerald;

            // Subtle dark silver-teal coastal clouds gently under-lit by Miami city glow (max ~0.08-0.14 lum)
            float cloudAlpha = 0.0;
            if (dir.y > 0.01) {
              vec2 cloudUv = dir.xz / (dir.y + 0.18);
              vec2 drift = vec2(uTime * 0.0085, -uTime * 0.0042);
              float n1 = fbm(cloudUv * 0.72 + drift);
              float n2 = fbm(cloudUv * 1.65 - drift * 1.35 + vec2(n1 * 0.8));
              float cloud = smoothstep(0.44, 0.78, n1 * 0.68 + n2 * 0.36);
              float horizonFade = smoothstep(0.01, 0.16, dir.y) * smoothstep(0.95, 0.22, dir.y);
              cloudAlpha = cloud * horizonFade;

              vec3 cloudDark = vec3(0.016, 0.030, 0.038);
              vec3 cloudLit = vec3(0.048, 0.078, 0.092);
              vec3 underGlow = mix(
                vec3(0.028, 0.056, 0.068),
                vec3(0.076, 0.056, 0.038),
                pow(cityDir, 1.6) * 0.55
              );
              float belly = smoothstep(0.38, 0.86, n2);
              vec3 cloudCol = mix(cloudDark, cloudLit, belly) + underGlow * (1.0 - dir.y) * 0.36;
              col = mix(col, cloudCol, cloudAlpha * 0.78);
            }

            // Small, crisp coastal moon with subtle tight halo
            vec3 moonDir = normalize(vec3(0.55, 0.44, -0.71));
            float moonDot = max(dot(dir, moonDir), 0.0);
            col += vec3(0.065, 0.11, 0.13) * pow(moonDot, 52.0) * 0.24 * (1.0 - cloudAlpha * 0.65);
            col += vec3(0.68, 0.78, 0.84) * smoothstep(0.99972, 0.99992, moonDot) * (1.0 - cloudAlpha * 0.85);

            // Sharp stars near zenith (masked by clouds & horizon mist)
            if (dir.y > 0.16) {
              vec2 starGrid = floor((dir.xz / (dir.y + 0.35)) * 185.0);
              float starRand = hash21(starGrid);
              if (starRand > 0.9935) {
                vec2 cellUv = fract((dir.xz / (dir.y + 0.35)) * 185.0) - 0.5;
                float d = length(cellUv);
                float core = smoothstep(0.22, 0.02, d);
                float twinkle = 0.65 + 0.35 * sin(uTime * (2.2 + starRand * 6.0) + starRand * 90.0);
                float starVis = smoothstep(0.16, 0.48, dir.y) * (1.0 - cloudAlpha * 0.92);
                vec3 starTint = mix(vec3(0.72, 0.90, 1.0), vec3(1.0, 0.94, 0.84), fract(starRand * 37.0));
                col += starTint * core * twinkle * starVis * 0.85;
              }
            }

            // Below horizon subtle dark marine floor
            if (dir.y < 0.0) {
              col = mix(horizonCol, vec3(0.008, 0.016, 0.022), smoothstep(0.0, -0.25, dir.y));
            }

            gl_FragColor = vec4(col, 1.0);
          }
        `
      })
    );

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    return mesh;
  }

  private buildGroundAndBiscayneBay(
    textures: RealCityTextures,
    res: CityResources,
    timeUniforms: { value: number }[]
  ): THREE.Group {
    const group = new THREE.Group();

    // Exact meter-aligned Downtown Miami / Biscayne Bay real satellite ground plane
    // Mosaic bounds relative to origin (25.7742, -80.1902): X=[-1552.6, 1200.7], Z=[-1199.7, 1534.3]
    const satW = 2753.3;
    const satH = 2734.0;
    const satCenterX = -175.95;
    const satCenterZ = 167.3;
    const satMinX = satCenterX - satW * 0.5;
    const satMinZ = satCenterZ - satH * 0.5;

    const satGeo = trackGeo(res, new THREE.PlaneGeometry(satW, satH));
    satGeo.rotateX(-Math.PI / 2);
    const satMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        map: textures.groundAerial,
        roughness: 0.84,
        metalness: 0.1
      })
    );
    const satGround = new THREE.Mesh(satGeo, satMat);
    satGround.position.set(satCenterX, -0.44, satCenterZ);
    satGround.receiveShadow = true;
    group.add(satGround);

    // Animated dark-teal shimmering Biscayne Bay water plane at y = -0.34
    // Blends seamlessly with miami_ground_aerial.jpg shoreline, marinas & Brickell Key (no straight seawall!)
    const uTime = { value: 0 };
    timeUniforms.push(uTime);

    const waterGeo = trackGeo(res, new THREE.PlaneGeometry(3800, 3800, 1, 1));
    waterGeo.rotateX(-Math.PI / 2);

    const waterMat = trackMat(
      res,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime,
          uAerialMap: { value: textures.groundAerial },
          uAerialBounds: {
            value: new THREE.Vector4(satMinX, satMinZ, 1.0 / satW, 1.0 / satH)
          }
        },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform sampler2D uAerialMap;
          uniform vec4 uAerialBounds;
          varying vec3 vWorldPos;

          float hash21(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.12);
            return fract(p.x * p.y);
          }

          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
              mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          float waveHeight(vec2 p, float t) {
            float w = 0.0;
            w += sin(p.x * 0.14 + p.y * 0.08 + t * 1.15) * 0.35;
            w += sin(p.x * -0.09 + p.y * 0.17 - t * 0.92) * 0.28;
            w += (vnoise(p * 0.11 + vec2(t * 0.38, -t * 0.26)) - 0.5) * 0.65;
            w += (vnoise(p * 0.29 - vec2(t * 0.55, t * 0.41)) - 0.5) * 0.32;
            return w;
          }

          void main() {
            vec2 xz = vWorldPos.xz;

            // Compute exact meter-aligned UV on miami_ground_aerial.jpg
            vec2 aerialUv = vec2(
              (xz.x - uAerialBounds.x) * uAerialBounds.z,
              1.0 - (xz.y - uAerialBounds.y) * uAerialBounds.w
            );
            bool inAerial =
              aerialUv.x >= 0.0 && aerialUv.x <= 1.0 &&
              aerialUv.y >= 0.0 && aerialUv.y <= 1.0;

            // Coastal bay zone mask: keeps downtown land interior dry, allows Biscayne Bay,
            // Brickell Key channels, marinas, and south bay to shimmer organically
            float eastBayZone = smoothstep(236.0, 278.0, xz.x);
            float southBayZone = smoothstep(525.0, 585.0, xz.y) * smoothstep(95.0, 210.0, xz.x);
            float riverMouthZone =
              smoothstep(130.0, 240.0, xz.x) *
              smoothstep(60.0, 145.0, xz.y) *
              smoothstep(340.0, 230.0, xz.y);
            float coastalZone = max(eastBayZone, max(southBayZone, riverMouthZone * 0.85));

            float waterMask = 0.96;
            if (inAerial) {
              vec3 aerialCol = texture2D(uAerialMap, aerialUv).rgb;
              float lum = dot(aerialCol, vec3(0.299, 0.587, 0.114));
              // Dark water pixels in aerial mosaic blend smoothly into shimmering water;
              // brighter concrete marinas, piers, and Brickell Key stay visible underneath
              float darkWater = smoothstep(0.155, 0.068, lum);
              float openBayFar = smoothstep(740.0, 920.0, xz.x);
              waterMask = clamp(max(darkWater * coastalZone, openBayFar), 0.0, 0.94);
            } else {
              // Outside aerial mosaic to the east/south is open Biscayne Bay
              waterMask = smoothstep(230.0, 320.0, xz.x) * 0.96;
            }

            if (waterMask < 0.015) discard;

            // Animated wave normal via finite differences
            float eps = 0.65;
            float hC = waveHeight(xz, uTime);
            float hX = waveHeight(xz + vec2(eps, 0.0), uTime);
            float hZ = waveHeight(xz + vec2(0.0, eps), uTime);
            vec3 N = normalize(vec3((hC - hX) * 0.42, 1.0, (hC - hZ) * 0.42));

            vec3 V = normalize(cameraPosition - vWorldPos);
            float NdotV = clamp(dot(N, V), 0.0, 1.0);
            float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

            // Deep dark coastal Biscayne Bay body & moody night sky reflection
            vec3 deepTeal = vec3(0.008, 0.032, 0.044);
            vec3 shallowTeal = vec3(0.018, 0.064, 0.078);
            vec3 skyRefl = vec3(0.032, 0.064, 0.078);

            vec3 col = mix(deepTeal, shallowTeal, clamp(hC * 0.45 + 0.45, 0.0, 1.0));
            col = mix(col, skyRefl, fresnel * 0.78);

            // Shimmering skyline & marina light streaks dancing across wave crests
            vec3 R = reflect(-V, N);
            float shimmerBand = sin(xz.y * 0.032 + R.z * 9.0) * 0.5 + 0.5;
            float glint = pow(clamp(dot(N, normalize(vec3(-0.35, 0.72, 0.28))), 0.0, 1.0), 22.0);
            float glint2 = pow(clamp(dot(N, normalize(vec3(0.45, 0.62, -0.55))), 0.0, 1.0), 30.0);

            float shoreProximity = smoothstep(950.0, 260.0, xz.x);
            vec3 warmSkylineGlint = vec3(0.95, 0.64, 0.30) * glint * (0.28 + 0.42 * shimmerBand) * shoreProximity;
            vec3 cyanSkylineGlint = vec3(0.14, 0.62, 0.72) * glint2 * 0.26;
            col += (warmSkylineGlint + cyanSkylineGlint) * (0.45 + 0.55 * fresnel);

            // Distance coastal mist blend matching #071116 dark night fog
            float dist = length(cameraPosition - vWorldPos);
            float fogAmt = 1.0 - exp(-pow(dist * 0.00105, 2.0));
            vec3 mistCol = vec3(0.027, 0.066, 0.086);
            col = mix(col, mistCol, clamp(fogAmt, 0.0, 0.88));

            gl_FragColor = vec4(col, waterMask * 0.90);
          }
        `
      })
    );

    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(520, -0.34, 140);
    water.renderOrder = -2;
    group.add(water);

    return group;
  }

  private buildRoadRibbon(
    samples: readonly TrackSample[],
    textures: RealCityTextures,
    wetUniforms: WetRoadUniforms,
    res: CityResources
  ): THREE.Mesh {
    const n = samples.length;
    const positions = new Float32Array((n + 1) * 2 * 3);
    const normals = new Float32Array((n + 1) * 2 * 3);
    const uvs = new Float32Array((n + 1) * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= n; i++) {
      const sp = samples[i % n];
      const sVal = i === n ? samples[n - 1].s + 3 : sp.s;
      const hw = sp.halfWidth + 0.6;
      const base = i * 2;

      positions[base * 3] = sp.point.x - sp.right.x * hw;
      positions[base * 3 + 1] = sp.point.y - sp.right.y * hw;
      positions[base * 3 + 2] = sp.point.z - sp.right.z * hw;

      positions[(base + 1) * 3] = sp.point.x + sp.right.x * hw;
      positions[(base + 1) * 3 + 1] = sp.point.y + sp.right.y * hw;
      positions[(base + 1) * 3 + 2] = sp.point.z + sp.right.z * hw;

      normals[base * 3] = sp.normal.x;
      normals[base * 3 + 1] = sp.normal.y;
      normals[base * 3 + 2] = sp.normal.z;

      normals[(base + 1) * 3] = sp.normal.x;
      normals[(base + 1) * 3 + 1] = sp.normal.y;
      normals[(base + 1) * 3 + 2] = sp.normal.z;

      const v = sVal / 14;
      uvs[base * 2] = 0;
      uvs[base * 2 + 1] = v;
      uvs[(base + 1) * 2] = 2.0;
      uvs[(base + 1) * 2 + 1] = v;

      if (i < n) {
        const a = base;
        const b = base + 1;
        const c = base + 2;
        const d = base + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = trackGeo(res, new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mat = trackMat(
      res,
      new THREE.MeshPhysicalMaterial({
        color: '#222833',
        map: textures.asphaltColor,
        normalMap: textures.asphaltNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.asphaltRoughness,
        roughness: 0.72,
        metalness: 0.08,
        clearcoat: 0.34,
        clearcoatRoughness: 0.18,
        envMapIntensity: 0.82
      })
    );

    mat.customProgramCacheKey = () => 'apex_wet_asphalt_nfs_heat_v5';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = wetUniforms.uTime;
      shader.uniforms.uCarPos = wetUniforms.uCarPos;
      shader.uniforms.uCarFwd = wetUniforms.uCarFwd;
      shader.uniforms.uBrakeGlow = wetUniforms.uBrakeGlow;
      shader.uniforms.uFlameGlow = wetUniforms.uFlameGlow;
      shader.uniforms.uFlameColor = wetUniforms.uFlameColor;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vWetWorldPos;
          `
        )
        .replace(
          '#include <project_vertex>',
          /* glsl */ `
          #include <project_vertex>
          vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform vec3 uCarPos;
          uniform vec3 uCarFwd;
          uniform float uBrakeGlow;
          uniform float uFlameGlow;
          uniform vec3 uFlameColor;
          varying vec3 vWetWorldPos;

          float wetHash(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.73);
            return fract(p.x * p.y);
          }

          float wetNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), u.x),
              mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          float wetFbm(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
            for (int i = 0; i < 3; i++) {
              v += a * wetNoise(p);
              p = m * p * 2.03 + vec2(13.4, 29.2);
              a *= 0.5;
            }
            return v;
          }

          vec2 rainRippleGrad(vec2 p, float t) {
            vec2 cell = floor(p);
            vec2 f = fract(p) - 0.5;
            float rnd = wetHash(cell);
            float phase = fract(t * (0.75 + rnd * 0.65) + rnd * 19.3);
            vec2 dropCenter = (vec2(wetHash(cell + 3.1), wetHash(cell + 7.7)) - 0.5) * 0.45;
            vec2 dVec = f - dropCenter;
            float d = length(dVec);
            float ring = sin((d - phase * 0.46) * 44.0) * exp(-d * 9.5) * (1.0 - phase) * smoothstep(0.48, 0.06, d);
            return normalize(dVec + vec2(1e-4)) * ring;
          }
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          float puddleMacro = wetFbm(vWetWorldPos.xz * 0.048);
          float puddleDetail = wetNoise(vWetWorldPos.xz * 0.22);
          float wetPuddleMask = smoothstep(0.46, 0.67, puddleMacro * 0.82 + puddleDetail * 0.22);
          // Wet water-filled asphalt deepens in albedo and turns mirror-glossy in puddles with balanced night IBL
          diffuseColor.rgb *= mix(0.86, 0.48, wetPuddleMask);
          roughnessFactor = mix(roughnessFactor, 0.075, wetPuddleMask * 0.90);
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #include <normal_fragment_maps>
          vec2 wetRippleG =
            rainRippleGrad(vWetWorldPos.xz * 1.35, uTime) +
            rainRippleGrad(vWetWorldPos.xz * 2.15 + vec2(5.2, 8.7), uTime * 1.18) * 0.65;
          normal = normalize(mix(normal, nonPerturbedNormal, wetPuddleMask * 0.82));
          normal = normalize(normal + vec3(wetRippleG.x, wetRippleG.y, 0.0) * (0.045 * wetPuddleMask));
          `
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          vec3 wetViewDir = normalize(cameraPosition - vWetWorldPos);
          vec3 wetWorldN = normalize(vec3(wetRippleG.x * 0.14 * wetPuddleMask, 1.0, wetRippleG.y * 0.14 * wetPuddleMask));
          float wetNdotV = clamp(dot(wetWorldN, wetViewDir), 0.0, 1.0);
          float wetFresnel = pow(1.0 - wetNdotV, 3.8);

          // Grazing-angle wet-road Fresnel reflections of dark moody night sky & crisp street shimmer
          vec3 wetReflSky = vec3(0.016, 0.042, 0.054) * wetFresnel * (0.10 + 0.48 * wetPuddleMask);
          float streetStreak = pow(0.5 + 0.5 * sin(vWetWorldPos.x * 0.14 + vWetWorldPos.z * 0.11 + wetRippleG.x * 3.0), 3.0);
          vec3 wetCityShimmer = mix(
            vec3(0.56, 0.34, 0.14),
            vec3(0.06, 0.34, 0.42),
            wetNoise(vWetWorldPos.xz * 0.032)
          ) * streetStreak * wetFresnel * (0.03 + 0.14 * wetPuddleMask);

          // Live player rear taillight + exhaust flame reflections projected onto wet asphalt
          vec3 relCar = vWetWorldPos - uCarPos;
          float vertGate = exp(-abs(relCar.y) * 1.35);
          vec2 fwd2 = normalize(uCarFwd.xz + vec2(1e-5));
          vec2 right2 = vec2(-fwd2.y, fwd2.x);
          float backDist = -dot(relCar.xz, fwd2);
          float sideDist = dot(relCar.xz, right2);

          float wetReflectBoost = 0.36 + 1.15 * wetPuddleMask + 0.30 * wetFresnel;

          // Twin rear taillight crimson streaks + subtle diffuser bounce (1.2m .. 10.5m behind car)
          float tailLong = smoothstep(1.20, 2.35, backDist) * exp(-max(0.0, backDist - 2.1) * 0.34);
          float tailSpread = 0.16 + max(0.0, backDist - 1.5) * 0.045;
          float leftLamp = exp(-pow(sideDist + 0.72, 2.0) / tailSpread);
          float rightLamp = exp(-pow(sideDist - 0.72, 2.0) / tailSpread);
          float centerBounce = exp(-pow(sideDist, 2.0) / (tailSpread * 1.65)) * 0.24;
          float tailMask = (leftLamp + rightLamp + centerBounce) * tailLong * vertGate;
          vec3 tailRefl = vec3(0.88, 0.045, 0.032) * uBrakeGlow * tailMask * wetReflectBoost;

          // Orange / purple exhaust flame reflection right behind rear diffuser (1.2m .. 6.8m)
          float flameFlicker = 0.82 + 0.18 * sin(uTime * 52.0 + backDist * 3.5);
          float flameLong = smoothstep(1.05, 1.95, backDist) * exp(-max(0.0, backDist - 1.85) * 0.48);
          float flameLat = exp(-pow(sideDist, 2.0) / (0.28 + max(0.0, backDist - 1.2) * 0.07));
          float flameMask = flameLong * flameLat * vertGate * flameFlicker;
          vec3 flameRefl = uFlameColor * 2.2 * uFlameGlow * flameMask * wetReflectBoost;

          // Subtle forward wet-puddle headlight sheen ahead of the player car
          float fwdDist = -backDist;
          float headLong = smoothstep(1.6, 4.0, fwdDist) * exp(-max(0.0, fwdDist - 4.0) * 0.095);
          float headLat = exp(-pow(sideDist, 2.0) / (1.8 + max(0.0, fwdDist) * 0.35));
          vec3 headRefl = vec3(0.28, 0.38, 0.44) * headLong * headLat * vertGate * (0.10 + 0.34 * wetPuddleMask);

          // Subtle raindrop ripple glint inside puddles
          float rippleGlint = pow(clamp(length(wetRippleG), 0.0, 1.0), 2.0) * wetPuddleMask * 0.10;

          totalEmissiveRadiance += wetReflSky + wetCityShimmer + tailRefl + flameRefl + headRefl + vec3(0.10, 0.20, 0.24) * rippleGlint;
          `
        );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildRoadMarkingsRibbon(
    samples: readonly TrackSample[],
    textures: RealCityTextures,
    res: CityResources
  ): THREE.Mesh {
    const n = samples.length;
    const positions = new Float32Array((n + 1) * 2 * 3);
    const uvs = new Float32Array((n + 1) * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= n; i++) {
      const sp = samples[i % n];
      const sVal = i === n ? samples[n - 1].s + 3 : sp.s;
      const hw = sp.halfWidth;
      const base = i * 2;

      positions[base * 3] = sp.point.x - sp.right.x * hw;
      positions[base * 3 + 1] = sp.point.y + 0.024;
      positions[base * 3 + 2] = sp.point.z - sp.right.z * hw;

      positions[(base + 1) * 3] = sp.point.x + sp.right.x * hw;
      positions[(base + 1) * 3 + 1] = sp.point.y + 0.024;
      positions[(base + 1) * 3 + 2] = sp.point.z + sp.right.z * hw;

      // 36m per 2048px cycle -> realistic MUTCD US dashed lane & painted arrow spacing
      const v = sVal / 36;
      uvs[base * 2] = 0;
      uvs[base * 2 + 1] = v;
      uvs[(base + 1) * 2] = 1;
      uvs[(base + 1) * 2 + 1] = v;

      if (i < n) {
        const a = base;
        const b = base + 1;
        const c = base + 2;
        const d = base + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = trackGeo(res, new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = trackMat(
      res,
      new THREE.MeshBasicMaterial({
        map: textures.roadMarkingsAlpha,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      })
    );

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    return mesh;
  }

  /**
   * Replaces old Tron neon guardrail ribbons with:
   * - Real 3D raised concrete curbs & brick-pavement sidewalks on downtown boulevards
   * - Textured Poly Haven concrete Jersey barriers w/ tiny amber highway reflectors on viaducts
   * - Crisp reflective yellow/black hairpin turn chevron signs (`>>>`) on sharp outside curves
   */
  private buildRoadEdgesAndBarriers(
    samples: readonly TrackSample[],
    textures: RealCityTextures,
    res: CityResources
  ): THREE.Group {
    const group = new THREE.Group();
    const n = samples.length;

    const concreteMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        map: textures.concreteColor,
        normalMap: textures.concreteNormal,
        roughnessMap: textures.concreteRoughness,
        color: '#626b7a',
        roughness: 0.84,
        metalness: 0.06,
        envMapIntensity: 0.45
      })
    );

    const sidewalkMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        map: textures.pavementColor,
        normalMap: textures.pavementNormal,
        roughnessMap: textures.pavementRoughness,
        color: '#58606d',
        roughness: 0.86,
        metalness: 0.05,
        envMapIntensity: 0.42
      })
    );

    // A) Surface Boulevard Raised Concrete Curbs + Brick Sidewalks (y <= 1.6m)
    const curbPos: number[] = [];
    const curbUv: number[] = [];
    const curbIdx: number[] = [];
    let curbVerts = 0;

    const walkPos: number[] = [];
    const walkUv: number[] = [];
    const walkIdx: number[] = [];
    let walkVerts = 0;

    // B) Elevated Viaduct Concrete Jersey Barriers (y > 1.6m)
    const jerseyPos: number[] = [];
    const jerseyUv: number[] = [];
    const jerseyIdx: number[] = [];
    let jerseyVerts = 0;

    const reflectorSpots: { x: number; y: number; z: number; yaw: number }[] = [];

    const pushQuad = (
      pArr: number[],
      uArr: number[],
      iArr: number[],
      vBase: number,
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number],
      u0: number,
      u1: number,
      v0: number,
      v1: number,
      flip: boolean
    ): number => {
      pArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      uArr.push(u0, v0, u1, v0, u0, v1, u1, v1);
      if (!flip) {
        iArr.push(vBase, vBase + 1, vBase + 2, vBase + 1, vBase + 3, vBase + 2);
      } else {
        iArr.push(vBase, vBase + 2, vBase + 1, vBase + 1, vBase + 2, vBase + 3);
      }
      return vBase + 4;
    };

    for (const side of [-1, 1]) {
      const flip = side < 0;
      for (let i = 0; i < n; i++) {
        const s0 = samples[i];
        const s1 = samples[(i + 1) % n];
        const v0 = s0.s / 5.0;
        const v1 = (i === n - 1 ? s0.s + 3.0 : s1.s) / 5.0;

        const isElevated = s0.point.y > 1.6 || s1.point.y > 1.6;

        if (!isElevated) {
          // Raised 0.18m vertical concrete curb face + 0.35m curb top lip
          const cIn0 = (s0.halfWidth + 0.55) * side;
          const cLip0 = (s0.halfWidth + 0.92) * side;
          const cOut0 = (s0.halfWidth + 3.85) * side;

          const cIn1 = (s1.halfWidth + 0.55) * side;
          const cLip1 = (s1.halfWidth + 0.92) * side;
          const cOut1 = (s1.halfWidth + 3.85) * side;

          const p0Base: [number, number, number] = [
            s0.point.x + s0.right.x * cIn0,
            s0.point.y - 0.02,
            s0.point.z + s0.right.z * cIn0
          ];
          const p0Top: [number, number, number] = [
            s0.point.x + s0.right.x * (cIn0 + 0.04 * side),
            s0.point.y + 0.17,
            s0.point.z + s0.right.z * (cIn0 + 0.04 * side)
          ];
          const p0Lip: [number, number, number] = [
            s0.point.x + s0.right.x * cLip0,
            s0.point.y + 0.18,
            s0.point.z + s0.right.z * cLip0
          ];
          const p0Out: [number, number, number] = [
            s0.point.x + s0.right.x * cOut0,
            s0.point.y + 0.16,
            s0.point.z + s0.right.z * cOut0
          ];

          const p1Base: [number, number, number] = [
            s1.point.x + s1.right.x * cIn1,
            s1.point.y - 0.02,
            s1.point.z + s1.right.z * cIn1
          ];
          const p1Top: [number, number, number] = [
            s1.point.x + s1.right.x * (cIn1 + 0.04 * side),
            s1.point.y + 0.17,
            s1.point.z + s1.right.z * (cIn1 + 0.04 * side)
          ];
          const p1Lip: [number, number, number] = [
            s1.point.x + s1.right.x * cLip1,
            s1.point.y + 0.18,
            s1.point.z + s1.right.z * cLip1
          ];
          const p1Out: [number, number, number] = [
            s1.point.x + s1.right.x * cOut1,
            s1.point.y + 0.16,
            s1.point.z + s1.right.z * cOut1
          ];

          // Curb vertical riser + top concrete coping
          curbVerts = pushQuad(curbPos, curbUv, curbIdx, curbVerts, p0Base, p0Top, p1Base, p1Top, 0, 0.15, v0, v1, flip);
          curbVerts = pushQuad(curbPos, curbUv, curbIdx, curbVerts, p0Top, p0Lip, p1Top, p1Lip, 0.15, 0.32, v0, v1, flip);

          // Textured brick sidewalk apron
          walkVerts = pushQuad(walkPos, walkUv, walkIdx, walkVerts, p0Lip, p0Out, p1Lip, p1Out, 0, 1.4, v0 * 1.25, v1 * 1.25, flip);
        } else {
          // Real sloped concrete Jersey barrier profile (1.05m tall, stepped base + top coping)
          const j0BaseIn = (s0.halfWidth + 0.55) * side;
          const j0MidIn = (s0.halfWidth + 0.72) * side;
          const j0TopIn = (s0.halfWidth + 0.80) * side;
          const j0TopOut = (s0.halfWidth + 1.12) * side;
          const j0BaseOut = (s0.halfWidth + 1.24) * side;

          const j1BaseIn = (s1.halfWidth + 0.55) * side;
          const j1MidIn = (s1.halfWidth + 0.72) * side;
          const j1TopIn = (s1.halfWidth + 0.80) * side;
          const j1TopOut = (s1.halfWidth + 1.12) * side;
          const j1BaseOut = (s1.halfWidth + 1.24) * side;

          const mk = (sp: TrackSample, off: number, dy: number): [number, number, number] => [
            sp.point.x + sp.right.x * off,
            sp.point.y + dy,
            sp.point.z + sp.right.z * off
          ];

          const a0 = mk(s0, j0BaseIn, -0.05);
          const b0 = mk(s0, j0MidIn, 0.34);
          const c0 = mk(s0, j0TopIn, 1.04);
          const d0 = mk(s0, j0TopOut, 1.04);
          const e0 = mk(s0, j0BaseOut, -0.35);

          const a1 = mk(s1, j1BaseIn, -0.05);
          const b1 = mk(s1, j1MidIn, 0.34);
          const c1 = mk(s1, j1TopIn, 1.04);
          const d1 = mk(s1, j1TopOut, 1.04);
          const e1 = mk(s1, j1BaseOut, -0.35);

          jerseyVerts = pushQuad(jerseyPos, jerseyUv, jerseyIdx, jerseyVerts, a0, b0, a1, b1, 0.0, 0.25, v0, v1, flip);
          jerseyVerts = pushQuad(jerseyPos, jerseyUv, jerseyIdx, jerseyVerts, b0, c0, b1, c1, 0.25, 0.65, v0, v1, flip);
          jerseyVerts = pushQuad(jerseyPos, jerseyUv, jerseyIdx, jerseyVerts, c0, d0, c1, d1, 0.65, 0.85, v0, v1, flip);
          jerseyVerts = pushQuad(jerseyPos, jerseyUv, jerseyIdx, jerseyVerts, d0, e0, d1, e1, 0.85, 1.4, v0, v1, flip);

          // Tiny amber highway delineator reflectors atop concrete Jersey barrier every ~12m
          if (i % 4 === 0) {
            const refOff = (s0.halfWidth + 0.94) * side;
            const yaw = Math.atan2(-s0.tangent.x, -s0.tangent.z);
            reflectorSpots.push({
              x: s0.point.x + s0.right.x * refOff,
              y: s0.point.y + 1.08,
              z: s0.point.z + s0.right.z * refOff,
              yaw
            });
          }
        }
      }
    }

    if (curbVerts > 0) {
      const cGeo = trackGeo(res, new THREE.BufferGeometry());
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPos, 3));
      cGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUv, 2));
      cGeo.setIndex(curbIdx);
      cGeo.computeVertexNormals();
      const cMesh = new THREE.Mesh(cGeo, concreteMat);
      cMesh.receiveShadow = true;
      group.add(cMesh);
    }

    if (walkVerts > 0) {
      const wGeo = trackGeo(res, new THREE.BufferGeometry());
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(walkPos, 3));
      wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(walkUv, 2));
      wGeo.setIndex(walkIdx);
      wGeo.computeVertexNormals();
      const wMesh = new THREE.Mesh(wGeo, sidewalkMat);
      wMesh.receiveShadow = true;
      group.add(wMesh);
    }

    if (jerseyVerts > 0) {
      const jGeo = trackGeo(res, new THREE.BufferGeometry());
      jGeo.setAttribute('position', new THREE.Float32BufferAttribute(jerseyPos, 3));
      jGeo.setAttribute('uv', new THREE.Float32BufferAttribute(jerseyUv, 2));
      jGeo.setIndex(jerseyIdx);
      jGeo.computeVertexNormals();
      const jMesh = new THREE.Mesh(jGeo, concreteMat);
      jMesh.receiveShadow = true;
      group.add(jMesh);
    }

    // Tiny amber reflectors along elevated concrete Jersey barriers
    if (reflectorSpots.length > 0) {
      const refGeo = trackGeo(res, new THREE.BoxGeometry(0.10, 0.08, 0.24));
      const refMat = trackMat(
        res,
        new THREE.MeshBasicMaterial({ color: '#ffae2b' })
      );
      const refInst = new THREE.InstancedMesh(refGeo, refMat, reflectorSpots.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < reflectorSpots.length; i++) {
        const r = reflectorSpots[i];
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0, r.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        refInst.setMatrixAt(i, dummy.matrix);
      }
      refInst.instanceMatrix.needsUpdate = true;
      group.add(refInst);
    }

    // C) Reflective Yellow/Black Hairpin Chevron Signs on the OUTSIDE of sharp turns
    const leftTurnSigns: { x: number; y: number; z: number; yaw: number }[] = [];
    const rightTurnSigns: { x: number; y: number; z: number; yaw: number }[] = [];
    let lastChevronS = -100;

    for (let i = 0; i < n; i++) {
      const sp = samples[i];
      if (Math.abs(sp.curvature) <= 0.005) continue;
      if (sp.s - lastChevronS < 13.5) continue;
      lastChevronS = sp.s;

      // curvature > 0 => LEFT turn => OUTSIDE is +right; curvature < 0 => RIGHT turn => OUTSIDE is -right
      const outsideSide = sp.curvature > 0 ? 1 : -1;
      const off = (sp.halfWidth + 1.55) * outsideSide;
      const baseYaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      // Angle sign slightly inward so oncoming driver headlights hit it dead-on
      const signYaw = baseYaw - outsideSide * 0.22;

      const entry = {
        x: sp.point.x + sp.right.x * off,
        y: sp.point.y,
        z: sp.point.z + sp.right.z * off,
        yaw: signYaw
      };

      if (sp.curvature > 0) leftTurnSigns.push(entry);
      else rightTurnSigns.push(entry);
    }

    const totalSigns = leftTurnSigns.length + rightTurnSigns.length;
    if (totalSigns > 0) {
      const signMat = trackMat(
        res,
        new THREE.MeshStandardMaterial({
          map: textures.chevronSignTexture,
          emissiveMap: textures.chevronSignTexture,
          emissive: new THREE.Color('#ffd046'),
          emissiveIntensity: 0.42,
          roughness: 0.26,
          metalness: 0.14
        })
      );
      const backMat = trackMat(
        res,
        new THREE.MeshStandardMaterial({
          color: '#232a34',
          roughness: 0.65,
          metalness: 0.55
        })
      );
      const postMat = trackMat(
        res,
        new THREE.MeshStandardMaterial({
          color: '#394252',
          roughness: 0.45,
          metalness: 0.72
        })
      );

      // Right-pointing chevron board (for RIGHT turns, signs on left outside)
      const rightFaceGeo = trackGeo(res, new THREE.PlaneGeometry(2.7, 1.28));
      // Left-pointing chevron board (for LEFT turns, mirror UVs cleanly without inverting normals)
      const leftFaceGeo = trackGeo(res, new THREE.PlaneGeometry(2.7, 1.28));
      const lUv = leftFaceGeo.getAttribute('uv');
      if (lUv) {
        for (let k = 0; k < lUv.count; k++) {
          lUv.setX(k, 1.0 - lUv.getX(k));
        }
        lUv.needsUpdate = true;
      }

      const backGeo = trackGeo(res, new THREE.BoxGeometry(2.74, 1.32, 0.08));
      const postGeo = trackGeo(res, new THREE.CylinderGeometry(0.055, 0.065, 2.2, 6));

      const dummy = new THREE.Object3D();

      if (rightTurnSigns.length > 0) {
        const instR = new THREE.InstancedMesh(rightFaceGeo, signMat, rightTurnSigns.length);
        for (let i = 0; i < rightTurnSigns.length; i++) {
          const s = rightTurnSigns[i];
          const sinY = Math.sin(s.yaw);
          const cosY = Math.cos(s.yaw);
          dummy.position.set(s.x + sinY * 0.055, s.y + 1.82, s.z + cosY * 0.055);
          dummy.rotation.set(0, s.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          instR.setMatrixAt(i, dummy.matrix);
        }
        instR.instanceMatrix.needsUpdate = true;
        group.add(instR);
      }

      if (leftTurnSigns.length > 0) {
        const instL = new THREE.InstancedMesh(leftFaceGeo, signMat, leftTurnSigns.length);
        for (let i = 0; i < leftTurnSigns.length; i++) {
          const s = leftTurnSigns[i];
          const sinY = Math.sin(s.yaw);
          const cosY = Math.cos(s.yaw);
          dummy.position.set(s.x + sinY * 0.055, s.y + 1.82, s.z + cosY * 0.055);
          dummy.rotation.set(0, s.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          instL.setMatrixAt(i, dummy.matrix);
        }
        instL.instanceMatrix.needsUpdate = true;
        group.add(instL);
      }

      const allSigns = [...rightTurnSigns, ...leftTurnSigns];
      const backInst = new THREE.InstancedMesh(backGeo, backMat, allSigns.length);
      const postInst = new THREE.InstancedMesh(postGeo, postMat, allSigns.length * 2);

      let pIdx = 0;
      for (let i = 0; i < allSigns.length; i++) {
        const s = allSigns[i];
        dummy.position.set(s.x, s.y + 1.82, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        backInst.setMatrixAt(i, dummy.matrix);

        const cosY = Math.cos(s.yaw);
        const sinY = Math.sin(s.yaw);
        for (const px of [-0.95, 0.95]) {
          dummy.position.set(
            s.x + cosY * px - sinY * 0.05,
            s.y + 1.1,
            s.z - sinY * px - cosY * 0.05
          );
          dummy.rotation.set(0, s.yaw, 0);
          dummy.updateMatrix();
          postInst.setMatrixAt(pIdx++, dummy.matrix);
        }
      }
      backInst.instanceMatrix.needsUpdate = true;
      postInst.instanceMatrix.needsUpdate = true;
      group.add(backInst, postInst);
    }

    return group;
  }

  private buildRoadUndersideAndPillars(
    samples: readonly TrackSample[],
    textures: RealCityTextures,
    res: CityResources
  ): THREE.Group {
    const group = new THREE.Group();
    const concreteMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        map: textures.concreteColor,
        normalMap: textures.concreteNormal,
        roughnessMap: textures.concreteRoughness,
        color: '#565f6e',
        roughness: 0.86,
        envMapIntensity: 0.42
      })
    );

    // Solid concrete deck belly underneath elevated viaduct segments (y > 1.2m)
    const bellyPos: number[] = [];
    const bellyUv: number[] = [];
    const bellyIdx: number[] = [];
    let bVert = 0;
    const n = samples.length;

    for (let i = 0; i < n; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % n];
      if (s0.point.y <= 1.2 && s1.point.y <= 1.2) continue;

      const w0 = s0.halfWidth + 1.2;
      const w1 = s1.halfWidth + 1.2;
      const y0 = s0.point.y - 0.52;
      const y1 = s1.point.y - 0.52;

      bellyPos.push(
        s0.point.x - s0.right.x * w0, y0, s0.point.z - s0.right.z * w0,
        s0.point.x + s0.right.x * w0, y0, s0.point.z + s0.right.z * w0,
        s1.point.x - s1.right.x * w1, y1, s1.point.z - s1.right.z * w1,
        s1.point.x + s1.right.x * w1, y1, s1.point.z + s1.right.z * w1
      );
      bellyUv.push(0, s0.s / 10, 2, s0.s / 10, 0, s1.s / 10, 2, s1.s / 10);
      bellyIdx.push(bVert, bVert + 2, bVert + 1, bVert + 1, bVert + 2, bVert + 3);
      bVert += 4;
    }

    if (bVert > 0) {
      const bGeo = trackGeo(res, new THREE.BufferGeometry());
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bellyPos, 3));
      bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bellyUv, 2));
      bGeo.setIndex(bellyIdx);
      bGeo.computeVertexNormals();
      group.add(new THREE.Mesh(bGeo, concreteMat));
    }

    // Instanced viaduct concrete columns + crosshead pier caps where road is elevated (y > 1.8m)
    const elevatedSamples: TrackSample[] = [];
    for (let i = 0; i < samples.length; i += 14) {
      if (samples[i].point.y > 1.8) elevatedSamples.push(samples[i]);
    }

    if (elevatedSamples.length > 0) {
      const colGeo = trackGeo(res, new THREE.CylinderGeometry(1.1, 1.32, 1, 10));
      const capGeo = trackGeo(res, new THREE.BoxGeometry(22.5, 1.05, 2.2));
      const inst = new THREE.InstancedMesh(colGeo, concreteMat, elevatedSamples.length * 2);
      const capInst = new THREE.InstancedMesh(capGeo, concreteMat, elevatedSamples.length);

      const dummy = new THREE.Object3D();
      let idx = 0;
      for (let i = 0; i < elevatedSamples.length; i++) {
        const sp = elevatedSamples[i];
        const h = sp.point.y + 0.5;
        const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);

        dummy.position.set(sp.point.x, sp.point.y - 0.95, sp.point.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        capInst.setMatrixAt(i, dummy.matrix);

        for (const side of [-1, 1]) {
          const off = sp.halfWidth * 0.65 * side;
          dummy.position.set(
            sp.point.x + sp.right.x * off,
            h * 0.5 - 0.75,
            sp.point.z + sp.right.z * off
          );
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, h, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(idx++, dummy.matrix);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      capInst.instanceMatrix.needsUpdate = true;
      group.add(inst, capInst);
    }

    return group;
  }

  private buildApexCurbs(
    samples: readonly TrackSample[],
    textures: RealCityTextures,
    res: CityResources
  ): THREE.Mesh | null {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vCount = 0;

    for (let i = 0; i < samples.length; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % samples.length];
      if (Math.abs(s0.curvature) < 0.0045) continue;

      // curvature > 0 => LEFT turn => INSIDE apex is -right; curvature < 0 => RIGHT turn => INSIDE apex is +right
      const side = s0.curvature > 0 ? -1 : 1;
      const inOff = s0.halfWidth - 0.85;
      const outOff = s0.halfWidth + 0.35;

      const p0x = s0.point.x + s0.right.x * inOff * side;
      const p0y = s0.point.y + 0.035;
      const p0z = s0.point.z + s0.right.z * inOff * side;

      const p1x = s0.point.x + s0.right.x * outOff * side;
      const p1y = s0.point.y + 0.095;
      const p1z = s0.point.z + s0.right.z * outOff * side;

      const p2x = s1.point.x + s1.right.x * inOff * side;
      const p2y = s1.point.y + 0.035;
      const p2z = s1.point.z + s1.right.z * inOff * side;

      const p3x = s1.point.x + s1.right.x * outOff * side;
      const p3y = s1.point.y + 0.095;
      const p3z = s1.point.z + s1.right.z * outOff * side;

      positions.push(p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z);
      uvs.push(0, s0.s * 0.25, 1, s0.s * 0.25, 0, s1.s * 0.25, 1, s1.s * 0.25);

      if (side > 0) {
        indices.push(vCount, vCount + 1, vCount + 2, vCount + 1, vCount + 3, vCount + 2);
      } else {
        indices.push(vCount, vCount + 2, vCount + 1, vCount + 1, vCount + 2, vCount + 3);
      }
      vCount += 4;
    }

    if (vCount === 0) return null;

    const geo = trackGeo(res, new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        map: textures.curbTexture,
        roughness: 0.65,
        metalness: 0.05
      })
    );
    return new THREE.Mesh(geo, mat);
  }

  /**
   * Realistic concrete overpass gallery ribs & recessed warm sodium highway strip
   * fixtures along the elevated MacArthur Viaduct (replacing old Tron cyan toruses).
   */
  private buildTunnel(
    samples: readonly TrackSample[],
    textures: RealCityTextures,
    res: CityResources
  ): THREE.Group | null {
    const tunnelSamples = samples.filter((s) => s.inTunnel);
    if (tunnelSamples.length < 4) return null;

    const group = new THREE.Group();
    const concreteMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        map: textures.concreteColor,
        normalMap: textures.concreteNormal,
        roughnessMap: textures.concreteRoughness,
        color: '#4c5564',
        roughness: 0.80,
        envMapIntensity: 0.44
      })
    );
    const fixtureMat = trackMat(
      res,
      new THREE.MeshBasicMaterial({ color: '#ffd9a8' })
    );

    // Build architectural rectangular concrete portal frame (left column + right column + overhead girder)
    const span = 23.6;
    const h = 7.8;
    const colL = new THREE.BoxGeometry(1.15, h, 1.35);
    colL.translate(-span * 0.5, h * 0.5, 0);
    const colR = new THREE.BoxGeometry(1.15, h, 1.35);
    colR.translate(span * 0.5, h * 0.5, 0);
    const beam = new THREE.BoxGeometry(span + 1.2, 1.25, 1.55);
    beam.translate(0, h + 0.45, 0);

    const portalMerged = mergeGeometries(
      [
        toCleanNonIndexed(colL, true),
        toCleanNonIndexed(colR, true),
        toCleanNonIndexed(beam, true)
      ],
      false
    );
    colL.dispose();
    colR.dispose();
    beam.dispose();

    if (!portalMerged) return null;
    trackGeo(res, portalMerged);

    const lampStripGeo = trackGeo(res, new THREE.BoxGeometry(16.0, 0.14, 0.32));

    const step = 7;
    const count = Math.floor(tunnelSamples.length / step);
    const portalInst = new THREE.InstancedMesh(portalMerged, concreteMat, count);
    const lampInst = new THREE.InstancedMesh(lampStripGeo, fixtureMat, count);
    const dummy = new THREE.Object3D();

    let idx = 0;
    for (let i = 0; i < tunnelSamples.length && idx < count; i += step) {
      const sp = tunnelSamples[i];
      const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      dummy.position.set(sp.point.x, sp.point.y, sp.point.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      portalInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(sp.point.x, sp.point.y + h - 0.18, sp.point.z);
      dummy.updateMatrix();
      lampInst.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
    portalInst.instanceMatrix.needsUpdate = true;
    lampInst.instanceMatrix.needsUpdate = true;
    group.add(portalInst, lampInst);

    return group;
  }

  private buildStartFinishGantry(
    start: TrackSample,
    textures: RealCityTextures,
    res: CityResources
  ): THREE.Group {
    const group = new THREE.Group();
    const yaw = Math.atan2(-start.tangent.x, -start.tangent.z);
    group.position.set(start.point.x, start.point.y, start.point.z);
    group.rotation.y = yaw;

    const w = start.halfWidth * 2 + 2.6;
    const postMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        color: '#202836',
        metalness: 0.78,
        roughness: 0.34
      })
    );
    const postGeo = trackGeo(res, new THREE.BoxGeometry(0.9, 9.2, 0.9));
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(-w * 0.5, 4.6, 0);
    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(w * 0.5, 4.6, 0);

    const beamGeo = trackGeo(res, new THREE.BoxGeometry(w + 1, 2.2, 1.1));
    const beam = new THREE.Mesh(beamGeo, postMat);
    beam.position.set(0, 8.6, 0);

    const signMat = trackMat(
      res,
      new THREE.MeshBasicMaterial({
        map: textures.neonSignTextures[0]
      })
    );
    const signGeo = trackGeo(res, new THREE.PlaneGeometry(w - 2, 1.9));
    const frontSign = new THREE.Mesh(signGeo, signMat);
    frontSign.position.set(0, 8.6, 0.58);
    const backSign = new THREE.Mesh(signGeo, signMat);
    backSign.position.set(0, 8.6, -0.58);
    backSign.rotation.y = Math.PI;

    const stripMat = trackMat(
      res,
      new THREE.MeshBasicMaterial({ color: '#00f0ff' })
    );
    const stripGeo = trackGeo(res, new THREE.BoxGeometry(w + 0.4, 0.16, 1.2));
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, 7.45, 0);

    group.add(leftPost, rightPost, beam, frontSign, backSign, strip);
    return group;
  }

  private buildHighwayGantries(
    track: Track,
    textures: RealCityTextures,
    res: CityResources
  ): THREE.Group {
    const group = new THREE.Group();
    const totalLen = track.getTotalLength();
    const fracs = [0.22, 0.52, 0.78];

    const frameMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        color: '#2a3344',
        metalness: 0.75,
        roughness: 0.36
      })
    );
    const pGeo = trackGeo(res, new THREE.BoxGeometry(0.65, 8.4, 0.65));
    const signGeo = trackGeo(res, new THREE.PlaneGeometry(11.5, 2.2));

    fracs.forEach((f, i) => {
      const sp = track.sampleByDistance(totalLen * f);
      const g = new THREE.Group();
      const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      g.position.set(sp.point.x, sp.point.y, sp.point.z);
      g.rotation.y = yaw;

      const w = sp.halfWidth * 2 + 2.4;
      const lp = new THREE.Mesh(pGeo, frameMat);
      lp.position.set(-w * 0.5, 4.2, 0);
      const rp = new THREE.Mesh(pGeo, frameMat);
      rp.position.set(w * 0.5, 4.2, 0);
      const beamGeo = trackGeo(res, new THREE.BoxGeometry(w + 0.8, 0.55, 0.65));
      const beam = new THREE.Mesh(beamGeo, frameMat);
      beam.position.set(0, 8.2, 0);

      const signTex =
        textures.neonSignTextures[(i + 1) % textures.neonSignTextures.length];
      const signMat = trackMat(
        res,
        new THREE.MeshBasicMaterial({
          map: signTex,
          side: THREE.DoubleSide
        })
      );
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(0, 8.2, 0.38);

      g.add(lp, rp, beam, sign);
      group.add(g);
    });

    return group;
  }

  /**
   * NFS Heat glowing holographic chevron race checkpoint arches (translucent
   * angled cyan/magenta light frames along key turns & checkpoints).
   */
  private buildCheckpointArches(
    track: Track,
    res: CityResources,
    timeUniforms: { value: number }[]
  ): THREE.Group {
    const group = new THREE.Group();
    const checkpoints = track.getCheckpoints();
    if (checkpoints.length === 0) return group;

    const uTime = { value: 0 };
    timeUniforms.push(uTime);

    // Translucent holographic angled chevron arch shader
    const holoMat = trackMat(
      res,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;

          void main() {
            // Arch frame silhouette: glowing side pylons + angled upper chevron lintel
            float xDist = abs(vUv.x - 0.5) * 2.0; // 0 at road center, 1 at outer edge
            float y = vUv.y;                      // 0 at road surface, 1 at top

            // Angled outer frame & top holographic chevron bar
            float sidePillar = smoothstep(0.84, 0.94, xDist) * smoothstep(1.0, 0.95, xDist);
            float innerPillar = smoothstep(0.76, 0.85, xDist) * smoothstep(0.92, 0.85, xDist);
            float topArch = smoothstep(0.76, 0.86, y) * smoothstep(1.0, 0.92, y);

            // Animated scrolling holographic chevron pattern along the pylons & top bar
            float chevPhase = fract((xDist * 5.0 - y * 3.0) - uTime * 1.45);
            float chevStripe = smoothstep(0.18, 0.42, chevPhase) * smoothstep(0.82, 0.56, chevPhase);

            // Fine horizontal holographic scanlines
            float scan = 0.78 + 0.22 * sin(y * 140.0 - uTime * 8.0);

            // Center translucent curtain fade (keeps track ahead crystal clear)
            float centerHaze = (1.0 - xDist) * smoothstep(0.45, 0.92, y) * 0.14;

            // Color split: electric NFS Heat cyan inner + hot Miami magenta outer accent
            vec3 cyan = vec3(0.0, 0.94, 1.0);
            vec3 magenta = vec3(1.0, 0.16, 0.54);
            vec3 col = mix(cyan, magenta, smoothstep(0.74, 0.96, xDist) * 0.82);

            float frameIntensity =
              sidePillar * (0.95 + 0.45 * chevStripe) +
              innerPillar * (0.35 + 0.45 * chevStripe) +
              topArch * (0.55 + 0.55 * chevStripe) +
              centerHaze;

            // Soft bottom ground feather
            float groundFade = smoothstep(0.0, 0.08, y);
            float alpha = clamp(frameIntensity * scan * groundFade * 0.72, 0.0, 0.92);
            if (alpha < 0.02) discard;

            gl_FragColor = vec4(col * (1.15 + 0.35 * chevStripe), alpha);
          }
        `
      })
    );

    const basePodGeo = trackGeo(res, new THREE.BoxGeometry(0.75, 0.55, 1.4));
    const basePodMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        color: '#1b2230',
        metalness: 0.8,
        roughness: 0.32
      })
    );
    const podInst = new THREE.InstancedMesh(basePodGeo, basePodMat, checkpoints.length * 2);

    const archPlaneGeo = trackGeo(res, new THREE.PlaneGeometry(1, 1));
    const dummy = new THREE.Object3D();
    let podIdx = 0;

    for (let i = 0; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      const yaw = Math.atan2(-cp.tangent.x, -cp.tangent.z);
      const span = cp.halfWidth * 2 + 2.2;
      const archH = 7.4;

      // Translucent angled holographic chevron gate
      const archMesh = new THREE.Mesh(archPlaneGeo, holoMat);
      archMesh.position.set(cp.point.x, cp.point.y + archH * 0.5, cp.point.z);
      archMesh.rotation.set(0, yaw, 0);
      archMesh.scale.set(span, archH, 1);
      archMesh.renderOrder = 3;
      group.add(archMesh);

      // Left & right ground emitter pods
      for (const side of [-1, 1]) {
        const off = (cp.halfWidth + 1.05) * side;
        dummy.position.set(
          cp.point.x + cp.right.x * off,
          cp.point.y + 0.28,
          cp.point.z + cp.right.z * off
        );
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        podInst.setMatrixAt(podIdx++, dummy.matrix);
      }
    }

    podInst.instanceMatrix.needsUpdate = true;
    group.add(podInst);

    return group;
  }

  private buildOSMBuildings(
    track: Track,
    textures: RealCityTextures,
    quality: QualityLevel,
    osmData: OSMMapData | null,
    res: CityResources,
    timeUniforms: { value: number }[]
  ): THREE.Group {
    const group = new THREE.Group();
    const archBuckets: Record<OSMBuilding['arch'], THREE.BufferGeometry[]> = {
      glass_tower: [],
      neon_commercial: [],
      waterfront_condo: [],
      concrete_midrise: []
    };

    const beaconSpots: { x: number; y: number; z: number; phase: number }[] = [];

    const maxBuildings =
      quality === 'low' ? 180 : quality === 'medium' ? 320 : 450;

    if (osmData && Array.isArray(osmData.buildings) && osmData.buildings.length > 0) {
      const trackSamples = track.getSamples();
      let placed = 0;
      for (const b of osmData.buildings) {
        if (placed >= maxBuildings) break;

        // Keep Biscayne Bay open water clear east of shoreline
        if (b.cx > 268 || b.pts.length < 3) continue;

        const centerSample = track.sampleAt(b.cx, b.cz);
        if (Math.abs(centerSample.lateralOffset) < centerSample.halfWidth + 12.5) {
          continue;
        }

        let hitsRoad = false;
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;

        // 1. Check all polygon vertices AND sampled points every ~4m along every polygon edge
        for (let i = 0; i < b.pts.length; i++) {
          const [px, pz] = b.pts[i];
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;

          const sp = track.sampleAt(px, pz);
          if (Math.abs(sp.lateralOffset) < sp.halfWidth + 11.5) {
            hitsRoad = true;
            break;
          }

          const [nx, nz] = b.pts[(i + 1) % b.pts.length];
          const edgeLen = Math.hypot(nx - px, nz - pz);
          const edgeSteps = Math.max(1, Math.ceil(edgeLen / 4.0));
          for (let k = 1; k < edgeSteps; k++) {
            const t = k / edgeSteps;
            const ex = px + (nx - px) * t;
            const ez = pz + (nz - pz) * t;
            const esp = track.sampleAt(ex, ez);
            if (Math.abs(esp.lateralOffset) < esp.halfWidth + 11.5) {
              hitsRoad = true;
              break;
            }
          }
          if (hitsRoad) break;
        }

        // 2. Check if any track centerline or road edge passes THROUGH the interior of this polygon
        if (!hitsRoad) {
          const aabbPad = 24;
          for (let i = 0; i < trackSamples.length; i++) {
            const sp = trackSamples[i];
            const sx = sp.point.x;
            const sz = sp.point.z;
            if (
              sx < minX - aabbPad ||
              sx > maxX + aabbPad ||
              sz < minZ - aabbPad ||
              sz > maxZ + aabbPad
            ) {
              continue;
            }
            const edgeOff = sp.halfWidth + 10.5;
            if (
              pointInPolygon(sx, sz, b.pts) ||
              pointInPolygon(sx - sp.right.x * edgeOff, sz - sp.right.z * edgeOff, b.pts) ||
              pointInPolygon(sx + sp.right.x * edgeOff, sz + sp.right.z * edgeOff, b.pts)
            ) {
              hitsRoad = true;
              break;
            }
          }
        }
        if (hitsRoad) continue;

        // Build Shape in (x, -z) plane so rotateX(-PI/2) extrudes upward (+Y)
        const shape = new THREE.Shape();
        for (let i = 0; i < b.pts.length; i++) {
          const [px, pz] = b.pts[i];
          if (i === 0) shape.moveTo(px, -pz);
          else shape.lineTo(px, -pz);
        }
        shape.closePath();

        const height = Math.max(10, Math.min(220, b.h));
        const extrude = new THREE.ExtrudeGeometry(shape, {
          depth: height,
          bevelEnabled: false,
          steps: 1
        });
        extrude.rotateX(-Math.PI / 2);
        normalizeBuildingUVs(extrude);

        const nonIdx = extrude.index ? extrude.toNonIndexed() : extrude;
        if (nonIdx !== extrude) extrude.dispose();
        archBuckets[b.arch].push(nonIdx);
        placed++;

        // Proportional rooftop mechanical penthouse sized strictly to footprint (NEVER overhangs!)
        const bw = maxX - minX;
        const bd = maxZ - minZ;
        const minDim = Math.min(bw, bd);
        const rawPentFoot = minDim * 0.42;
        let topY = height;
        let topCx = b.cx;
        let topCz = b.cz;

        if (height > 26 && rawPentFoot >= 4.0) {
          const pentCap = Math.min(12, Math.max(4, rawPentFoot));
          const pentW = Math.min(pentCap, bw * 0.42);
          const pentD = Math.min(pentCap, bd * 0.42);
          const pentH = Math.min(7.5, Math.max(2.6, height * 0.085));

          const midX = (minX + maxX) * 0.5;
          const midZ = (minZ + maxZ) * 0.5;

          let placeX: number | null = null;
          let placeZ: number | null = null;

          if (rectFitsPolygon(b.cx, b.cz, pentW * 0.52, pentD * 0.52, b.pts)) {
            placeX = b.cx;
            placeZ = b.cz;
          } else if (rectFitsPolygon(midX, midZ, pentW * 0.52, pentD * 0.52, b.pts)) {
            placeX = midX;
            placeZ = midZ;
          }

          if (placeX !== null && placeZ !== null) {
            const pent = new THREE.BoxGeometry(pentW, pentH, pentD);
            pent.translate(placeX, height + pentH * 0.5, placeZ);
            normalizeBuildingUVs(pent);
            const pNon = pent.index ? pent.toNonIndexed() : pent;
            if (pNon !== pent) pent.dispose();
            archBuckets.concrete_midrise.push(pNon);
            topY = height + pentH;
            topCx = placeX;
            topCz = placeZ;
          }
        }

        // Tall skyscraper blinking red FAA aviation warning beacons (replacing floating neon boxes!)
        if (height > 54 && pointInPolygon(topCx, topCz, b.pts)) {
          beaconSpots.push({
            x: topCx,
            y: topY,
            z: topCz,
            phase: (placed * 1.6180339) % (Math.PI * 2)
          });
        }
      }
    }

    // Supplement with architectural Brickell/Downtown skyline towers around perimeter
    // with exact 24m x 28m metric UV normalization (zero stretched windows!)
    const rand = seededRand(20260305);
    const totalOSM =
      archBuckets.glass_tower.length +
      archBuckets.neon_commercial.length +
      archBuckets.waterfront_condo.length +
      archBuckets.concrete_midrise.length;
    const fillerCount = totalOSM < 80 ? 160 : 65;
    const archKeys: OSMBuilding['arch'][] = [
      'glass_tower',
      'neon_commercial',
      'waterfront_condo',
      'concrete_midrise'
    ];

    for (let i = 0; i < fillerCount; i++) {
      const bx = -620 + rand() * 860;
      const bz = -640 + rand() * 1280;
      if (bx > 255) continue;
      const sp = track.sampleAt(bx, bz);
      if (Math.abs(sp.lateralOffset) < sp.halfWidth + 16) continue;

      const w = 18 + rand() * 28;
      const d = 18 + rand() * 28;
      const h = 24 + Math.pow(rand(), 1.5) * 145;
      const box = new THREE.BoxGeometry(w, h, d);
      box.translate(bx, h * 0.5, bz);
      normalizeBuildingUVs(box);
      const nonIdx = box.index ? box.toNonIndexed() : box;
      if (nonIdx !== box) box.dispose();
      archBuckets[archKeys[i % archKeys.length]].push(nonIdx);

      // Proportional penthouse on tall perimeter skyline towers
      const pentSize = Math.min(12, Math.max(4, Math.min(w, d) * 0.42));
      let topY = h;
      if (h > 32) {
        const pentH = Math.min(7.0, h * 0.08);
        const pent = new THREE.BoxGeometry(pentSize, pentH, pentSize);
        pent.translate(bx, h + pentH * 0.5, bz);
        normalizeBuildingUVs(pent);
        const pNon = pent.index ? pent.toNonIndexed() : pent;
        if (pNon !== pent) pent.dispose();
        archBuckets.concrete_midrise.push(pNon);
        topY = h + pentH;
      }

      if (h > 62) {
        beaconSpots.push({
          x: bx,
          y: topY,
          z: bz,
          phase: rand() * Math.PI * 2
        });
      }
    }

    const archMaterials: Record<OSMBuilding['arch'], THREE.MeshPhysicalMaterial> = {
      glass_tower: trackMat(
        res,
        new THREE.MeshPhysicalMaterial({
          color: '#8ea2b8',
          map: textures.buildingTextures[0],
          emissiveMap: textures.buildingTextures[0],
          emissive: new THREE.Color('#a8c8f0'),
          emissiveIntensity: 0.62,
          roughness: 0.22,
          metalness: 0.50,
          clearcoat: 0.60,
          envMapIntensity: 0.75
        })
      ),
      neon_commercial: trackMat(
        res,
        new THREE.MeshPhysicalMaterial({
          color: '#a4aebc',
          map: textures.buildingTextures[1],
          emissiveMap: textures.buildingTextures[1],
          emissive: new THREE.Color('#f0c8e2'),
          emissiveIntensity: 0.66,
          roughness: 0.34,
          metalness: 0.28,
          envMapIntensity: 0.65
        })
      ),
      waterfront_condo: trackMat(
        res,
        new THREE.MeshPhysicalMaterial({
          color: '#9fa6b2',
          map: textures.buildingTextures[2],
          emissiveMap: textures.buildingTextures[2],
          emissive: new THREE.Color('#f0d4ac'),
          emissiveIntensity: 0.60,
          roughness: 0.40,
          metalness: 0.22,
          envMapIntensity: 0.65
        })
      ),
      concrete_midrise: trackMat(
        res,
        new THREE.MeshPhysicalMaterial({
          color: '#8c94a2',
          map: textures.buildingTextures[3],
          normalMap: textures.concreteNormal,
          emissiveMap: textures.buildingTextures[3],
          emissive: new THREE.Color('#b8cce6'),
          emissiveIntensity: 0.50,
          roughness: 0.60,
          metalness: 0.16,
          envMapIntensity: 0.55
        })
      )
    };

    for (const key of archKeys) {
      const list = archBuckets[key];
      if (list.length === 0) continue;
      const merged = mergeGeometries(list, false);
      if (merged) {
        trackGeo(res, merged);
        const mesh = new THREE.Mesh(merged, archMaterials[key]);
        mesh.castShadow = quality === 'high';
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const g of list) g.dispose();
    }

    // Blinking Red FAA Aviation Warning Beacons + Steel Antenna Masts (InstancedMesh)
    if (beaconSpots.length > 0) {
      const uTime = { value: 0 };
      timeUniforms.push(uTime);

      const mastGeo = trackGeo(res, new THREE.CylinderGeometry(0.08, 0.16, 4.6, 5));
      const mastMat = trackMat(
        res,
        new THREE.MeshStandardMaterial({
          color: '#2d3542',
          metalness: 0.8,
          roughness: 0.4
        })
      );
      const mastInst = new THREE.InstancedMesh(mastGeo, mastMat, beaconSpots.length);

      const phases = new Float32Array(beaconSpots.length);
      const dummy = new THREE.Object3D();

      const bulbGeo = trackGeo(res, new THREE.SphereGeometry(0.45, 8, 6));
      bulbGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

      const bulbMat = trackMat(
        res,
        new THREE.ShaderMaterial({
          uniforms: { uTime },
          vertexShader: /* glsl */ `
            attribute float aPhase;
            varying float vPhase;
            void main() {
              vPhase = aPhase;
              vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
              gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uTime;
            varying float vPhase;
            void main() {
              float blink = smoothstep(0.15, 0.88, sin(uTime * 2.6 + vPhase) * 0.5 + 0.5);
              vec3 col = mix(vec3(0.28, 0.02, 0.02), vec3(2.2, 0.14, 0.10), blink);
              gl_FragColor = vec4(col, 1.0);
            }
          `
        })
      );
      const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, beaconSpots.length);

      // Camera-facing additive FAA red beacon glow halo
      const faaHaloTex = trackTex(
        res,
        createGlowHaloTexture(
          'rgba(255, 70, 50, 1.0)',
          'rgba(255, 25, 20, 0.45)',
          'rgba(255, 0, 0, 0.0)'
        )
      );
      const haloGeo = trackGeo(res, new THREE.PlaneGeometry(5.2, 5.2));
      haloGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

      const haloMat = trackMat(
        res,
        new THREE.ShaderMaterial({
          uniforms: {
            uTime,
            uMap: { value: faaHaloTex }
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: /* glsl */ `
            attribute float aPhase;
            varying vec2 vUv;
            varying float vPhase;
            void main() {
              vUv = uv;
              vPhase = aPhase;
              vec3 center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
              vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
              vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
              vec3 worldPos = center + camRight * position.x + camUp * position.y;
              gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform sampler2D uMap;
            varying vec2 vUv;
            varying float vPhase;
            void main() {
              float blink = pow(smoothstep(0.10, 0.92, sin(uTime * 2.6 + vPhase) * 0.5 + 0.5), 1.6);
              vec4 tex = texture2D(uMap, vUv);
              float a = tex.a * (0.12 + 0.88 * blink);
              if (a < 0.01) discard;
              gl_FragColor = vec4(tex.rgb * (0.8 + 1.4 * blink), a);
            }
          `
        })
      );
      const haloInst = new THREE.InstancedMesh(haloGeo, haloMat, beaconSpots.length);

      for (let i = 0; i < beaconSpots.length; i++) {
        const b = beaconSpots[i];
        phases[i] = b.phase;

        dummy.position.set(b.x, b.y + 2.3, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mastInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(b.x, b.y + 4.75, b.z);
        dummy.updateMatrix();
        bulbInst.setMatrixAt(i, dummy.matrix);
        haloInst.setMatrixAt(i, dummy.matrix);
      }

      mastInst.instanceMatrix.needsUpdate = true;
      bulbInst.instanceMatrix.needsUpdate = true;
      haloInst.instanceMatrix.needsUpdate = true;
      group.add(mastInst, bulbInst, haloInst);
    }

    return group;
  }

  /**
   * Instanced curved gooseneck US streetlights:
   * - Tapered steel mast + smooth sweeping gooseneck arm + cobra luminaire head
   * - Warm sodium-vapor (#ffbe70) lamp heads + warm wet-asphalt light pools
   * - Camera-facing billboard glow sprites via custom GLSL instanced shader
   * - Records all luminaire world positions in lampPositions for GameEngine PointLights
   */
  private buildStreetlights(
    samples: readonly TrackSample[],
    quality: QualityLevel,
    lampPositions: { x: number; y: number; z: number }[],
    res: CityResources
  ): THREE.Group {
    const group = new THREE.Group();
    const step = quality === 'low' ? 18 : 12;
    const spots: { x: number; y: number; z: number; yaw: number; side: number }[] = [];

    for (let i = 0; i < samples.length; i += step) {
      const sp = samples[i];
      if (sp.inTunnel) continue;
      const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      for (const side of [-1, 1]) {
        const off = (sp.halfWidth + 1.85) * side;
        spots.push({
          x: sp.point.x + sp.right.x * off,
          y: sp.point.y,
          z: sp.point.z + sp.right.z * off,
          yaw,
          side
        });
      }
    }

    if (spots.length === 0) return group;

    // Build single merged curved gooseneck US streetlight pole geometry extending toward +X
    const parts: THREE.BufferGeometry[] = [];
    const basePlinth = new THREE.CylinderGeometry(0.18, 0.24, 0.55, 6);
    basePlinth.translate(0, 0.275, 0);
    parts.push(toCleanNonIndexed(basePlinth, false));
    basePlinth.dispose();

    const mast = new THREE.CylinderGeometry(0.085, 0.145, 6.75, 6);
    mast.translate(0, 3.65, 0);
    parts.push(toCleanNonIndexed(mast, false));
    mast.dispose();

    // Smooth curved gooseneck arm arching from (0, 6.95, 0) out to (+1.95, 7.82, 0)
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 6.85, 0),
      new THREE.Vector3(0.28, 7.55, 0),
      new THREE.Vector3(1.05, 7.92, 0),
      new THREE.Vector3(1.92, 7.80, 0)
    ]);
    const armTube = new THREE.TubeGeometry(armCurve, 7, 0.06, 5, false);
    parts.push(toCleanNonIndexed(armTube, false));
    armTube.dispose();

    // Cobra-head luminaire housing at tip of gooseneck arm
    const cobra = new THREE.BoxGeometry(0.88, 0.16, 0.34);
    cobra.translate(2.08, 7.76, 0);
    parts.push(toCleanNonIndexed(cobra, false));
    cobra.dispose();

    const poleMerged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    if (!poleMerged) return group;
    trackGeo(res, poleMerged);

    const poleMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        color: '#2b3444',
        metalness: 0.78,
        roughness: 0.34
      })
    );
    const poles = new THREE.InstancedMesh(poleMerged, poleMat, spots.length);

    // Warm sodium-vapor luminaire lens (#ffbe70)
    const lampGeo = trackGeo(res, new THREE.BoxGeometry(0.74, 0.08, 0.26));
    const lampMat = trackMat(
      res,
      new THREE.MeshBasicMaterial({ color: '#ffbe70' })
    );
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, spots.length);

    // Camera-facing billboard glow sprite around every luminaire (1 draw call, GPU billboarded!)
    const haloTex = trackTex(
      res,
      createGlowHaloTexture(
        'rgba(255, 224, 168, 0.95)',
        'rgba(255, 184, 96, 0.42)',
        'rgba(255, 130, 35, 0.0)'
      )
    );
    const haloGeo = trackGeo(res, new THREE.PlaneGeometry(2.6, 2.6));
    const haloMat = trackMat(
      res,
      new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: haloTex }
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            vec3 worldPos = center + camRight * position.x + camUp * position.y;
            gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          varying vec2 vUv;
          void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.01) discard;
            gl_FragColor = vec4(tex.rgb, tex.a * 0.48);
          }
        `
      })
    );
    const halos = new THREE.InstancedMesh(haloGeo, haloMat, spots.length);

    // Warm sodium wet-asphalt streetlamp light pools right below each luminaire
    const poolGeo = trackGeo(res, new THREE.PlaneGeometry(8.4, 8.4));
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = trackMat(
      res,
      new THREE.MeshBasicMaterial({
        map: haloTex,
        color: '#ffb45c',
        transparent: true,
        opacity: 0.085,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    const pools = new THREE.InstancedMesh(poolGeo, poolMat, spots.length);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < spots.length; i++) {
      const p = spots[i];
      // Pole local +X extends over the road: side === -1 (left edge) -> yaw; side === +1 (right edge) -> yaw + PI
      const poleYaw = p.side < 0 ? p.yaw : p.yaw + Math.PI;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, poleYaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      // Compute luminaire world position at +2.08m along local +X of pole
      const armIn = -p.side * 2.08;
      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      const lx = p.x + cos * armIn;
      const ly = p.y + 7.66;
      const lz = p.z - sin * armIn;

      lampPositions.push({ x: lx, y: ly - 0.35, z: lz });

      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(0, poleYaw, 0);
      dummy.updateMatrix();
      lamps.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lx, ly - 0.12, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      halos.setMatrixAt(i, dummy.matrix);

      const poolIn = -p.side * 2.45;
      dummy.position.set(p.x + cos * poolIn, p.y + 0.036, p.z - sin * poolIn);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.updateMatrix();
      pools.setMatrixAt(i, dummy.matrix);
    }

    poles.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    halos.instanceMatrix.needsUpdate = true;
    pools.instanceMatrix.needsUpdate = true;

    group.add(poles, lamps, halos, pools);
    return group;
  }

  /**
   * Fully instanced/merged US cantilevered traffic signals (4 draw calls total).
   */
  private buildTrafficSignals(
    track: Track,
    res: CityResources
  ): THREE.Group {
    const group = new THREE.Group();
    const totalLen = track.getTotalLength();
    const fracs = [0.06, 0.15, 0.34, 0.58, 0.72, 0.88];

    const validSignals: { sp: TrackSample; isAmber: boolean }[] = [];
    for (let i = 0; i < fracs.length; i++) {
      const sp = track.sampleByDistance(totalLen * fracs[i]);
      if (sp.inTunnel || sp.point.y > 2.0) continue;
      validSignals.push({ sp, isAmber: i % 3 === 0 });
    }
    if (validSignals.length === 0) return group;

    // 1. Merged pole + cantilevered mast arm geometry -> 1 InstancedMesh
    const mastPole = new THREE.CylinderGeometry(0.14, 0.18, 7.1, 6);
    mastPole.translate(0, 3.55, 0);
    const mastArm = new THREE.BoxGeometry(10.6, 0.22, 0.22);
    mastArm.translate(-5.2, 6.82, 0);
    const mastMerged = mergeGeometries(
      [toCleanNonIndexed(mastPole, false), toCleanNonIndexed(mastArm, false)],
      false
    );
    mastPole.dispose();
    mastArm.dispose();
    if (!mastMerged) return group;
    trackGeo(res, mastMerged);

    const metalMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        color: '#252c38',
        metalness: 0.8,
        roughness: 0.32
      })
    );
    const mastInst = new THREE.InstancedMesh(mastMerged, metalMat, validSignals.length);

    // 2. Instanced signal head housings (3 heads per intersection) -> 1 InstancedMesh
    const headOffsets = [-2.2, -5.8, -9.0];
    const housingGeo = trackGeo(res, new THREE.BoxGeometry(0.46, 1.18, 0.42));
    const housingMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        color: '#171b22',
        roughness: 0.52,
        metalness: 0.25
      })
    );
    const housingInst = new THREE.InstancedMesh(
      housingGeo,
      housingMat,
      validSignals.length * headOffsets.length
    );

    // 3. Instanced illuminated green & amber signal lenses -> 2 tiny InstancedMeshes
    const lensGeo = trackGeo(res, new THREE.CircleGeometry(0.14, 10));
    const greenMat = trackMat(res, new THREE.MeshBasicMaterial({ color: '#00ff88' }));
    const amberMat = trackMat(res, new THREE.MeshBasicMaterial({ color: '#ffaa00' }));

    const greenMatrices: THREE.Matrix4[] = [];
    const amberMatrices: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();
    const localMat = new THREE.Matrix4();
    const parentMat = new THREE.Matrix4();
    const combinedMat = new THREE.Matrix4();

    let hIdx = 0;
    for (let i = 0; i < validSignals.length; i++) {
      const { sp, isAmber } = validSignals[i];
      const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      const poleOff = sp.halfWidth + 1.4;

      dummy.position.set(
        sp.point.x + sp.right.x * poleOff,
        sp.point.y,
        sp.point.z + sp.right.z * poleOff
      );
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      parentMat.copy(dummy.matrix);
      mastInst.setMatrixAt(i, parentMat);

      for (let h = 0; h < headOffsets.length; h++) {
        const ox = headOffsets[h];
        localMat.makeTranslation(ox, 6.22, 0);
        combinedMat.multiplyMatrices(parentMat, localMat);
        housingInst.setMatrixAt(hIdx++, combinedMat);

        const lensY = isAmber ? 6.22 : 5.90;
        localMat.makeTranslation(ox, lensY, 0.22);
        combinedMat.multiplyMatrices(parentMat, localMat);
        if (isAmber) amberMatrices.push(combinedMat.clone());
        else greenMatrices.push(combinedMat.clone());
      }
    }

    mastInst.instanceMatrix.needsUpdate = true;
    housingInst.instanceMatrix.needsUpdate = true;
    group.add(mastInst, housingInst);

    if (greenMatrices.length > 0) {
      const greenInst = new THREE.InstancedMesh(lensGeo, greenMat, greenMatrices.length);
      for (let i = 0; i < greenMatrices.length; i++) {
        greenInst.setMatrixAt(i, greenMatrices[i]);
      }
      greenInst.instanceMatrix.needsUpdate = true;
      group.add(greenInst);
    }

    if (amberMatrices.length > 0) {
      const amberInst = new THREE.InstancedMesh(lensGeo, amberMat, amberMatrices.length);
      for (let i = 0; i < amberMatrices.length; i++) {
        amberInst.setMatrixAt(i, amberMatrices[i]);
      }
      amberInst.instanceMatrix.needsUpdate = true;
      group.add(amberInst);
    }

    return group;
  }

  private buildMiamiPalms(
    track: Track,
    quality: QualityLevel,
    res: CityResources
  ): THREE.Group {
    const group = new THREE.Group();
    const samples = track.getSamples();
    const step = quality === 'low' ? 24 : 14;
    const spots: { x: number; y: number; z: number }[] = [];

    for (let i = 0; i < samples.length; i += step) {
      const sp = samples[i];
      if (sp.point.y > 1.2 || sp.inTunnel) continue;
      if (sp.point.x > 80 || sp.point.z > 240) {
        const off = sp.halfWidth + 4.8;
        spots.push({
          x: sp.point.x + sp.right.x * off,
          y: sp.point.y,
          z: sp.point.z + sp.right.z * off
        });
      }
    }

    if (spots.length === 0) return group;

    const trunkGeo = trackGeo(res, new THREE.CylinderGeometry(0.14, 0.28, 8.8, 6));
    const trunkMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        color: '#46382b',
        roughness: 0.92
      })
    );

    const frondGeos: THREE.BufferGeometry[] = [];
    const frondCount = 9;
    for (let f = 0; f < frondCount; f++) {
      const angle = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.18;
      const len = 3.0 + (f % 3) * 0.35;
      const droop = 0.85 + (f % 2) * 0.25;
      const segs = 4;
      const fPos: number[] = [];
      const fIdx: number[] = [];
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const r = t * len;
        const y = Math.sin(t * Math.PI * 0.62) * 0.65 - t * t * droop;
        const halfW = (1 - t * 0.72) * (0.18 + Math.sin(t * Math.PI) * 0.26);
        fPos.push(-halfW, y, r, halfW, y, r);
        if (s < segs) {
          const b = s * 2;
          fIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
      fg.setIndex(fIdx);
      fg.rotateY(angle);
      fg.computeVertexNormals();
      frondGeos.push(fg.toNonIndexed());
      fg.dispose();
    }

    const crownGeo = trackGeo(
      res,
      mergeGeometries(frondGeos, false) ?? new THREE.ConeGeometry(2.4, 1.6, 7)
    );
    frondGeos.forEach((g) => g.dispose());

    const crownMat = trackMat(
      res,
      new THREE.MeshStandardMaterial({
        color: '#1b5832',
        roughness: 0.76,
        side: THREE.DoubleSide
      })
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, spots.length);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      dummy.position.set(s.x, s.y + 4.4, s.z);
      dummy.rotation.set(0.06, i * 1.1, 0.04);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x + 0.3, s.y + 8.9, s.z);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    }

    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    group.add(trunks, crowns);

    return group;
  }
}
