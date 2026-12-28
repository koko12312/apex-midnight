import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { QualityLevel, TrackSample } from '../types/game';
import { RealCityTextures } from './RealTextures';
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

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createGlowHaloTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255, 240, 210, 0.92)');
  grad.addColorStop(0.32, 'rgba(255, 195, 115, 0.42)');
  grad.addColorStop(1, 'rgba(255, 140, 40, 0)');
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

    const samples = track.getSamples();

    // 1. Biscayne Bay Water + Ground Base + Sidewalk Apron
    root.add(this.buildGroundAndBiscayneBay(textures));

    // 2. Real Poly Haven PBR Wet-Asphalt Road Ribbon + US Road Markings Overlay
    root.add(this.buildRoadRibbon(samples, textures));
    root.add(this.buildRoadMarkingsRibbon(samples, textures));
    root.add(this.buildSidewalkCurbs(samples, textures));
    root.add(this.buildRoadUndersideAndPillars(samples, textures));

    // 3. Red/White Apex Curbs on High-Curvature Turns
    const curbs = this.buildApexCurbs(samples, textures);
    if (curbs) root.add(curbs);

    // 4. Neon Guardrail Barriers
    root.add(this.buildGuardrails(samples));

    // 5. Elevated MacArthur Viaduct LED Tunnel / Overpass Arches
    const tunnel = this.buildTunnel(samples, textures);
    if (tunnel) root.add(tunnel);

    // 6. Start/Finish & US Highway Overhead Gantries
    root.add(this.buildStartFinishGantry(samples[0], textures));
    root.add(this.buildHighwayGantries(track, textures));
    root.add(this.buildGates(track));

    // 7. Real Extruded OpenStreetMap Downtown Miami Buildings (merged into 4 draw calls!)
    root.add(this.buildOSMBuildings(track, textures, quality, osmData));

    // 8. US Streetlights + Warm Road Light Pools + Traffic Signals + Miami Palms
    root.add(this.buildStreetlights(samples, quality));
    root.add(this.buildTrafficSignals(track));
    root.add(this.buildMiamiPalms(track, quality));

    return root;
  }

  private buildGroundAndBiscayneBay(textures: RealCityTextures): THREE.Group {
    const group = new THREE.Group();

    // Exact meter-aligned Downtown Miami / Biscayne Bay real satellite ground plane
    // Mosaic bounds relative to origin (25.7742, -80.1902): X=[-1552.6, 1200.7], Z=[-1199.7, 1534.3]
    const satW = 2753.3;
    const satH = 2734.0;
    const satGeo = new THREE.PlaneGeometry(satW, satH);
    satGeo.rotateX(-Math.PI / 2);
    const satMat = new THREE.MeshStandardMaterial({
      map: textures.groundAerial,
      roughness: 0.82,
      metalness: 0.12
    });
    const satGround = new THREE.Mesh(satGeo, satMat);
    satGround.position.set(-175.95, -0.22, 167.3);
    satGround.receiveShadow = true;
    group.add(satGround);

    // Subtle reflective sheen plane over Biscayne Bay water east of seawall (x > +280)
    const waterGeo = new THREE.PlaneGeometry(2200, 3200);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#061526',
      transparent: true,
      opacity: 0.52,
      roughness: 0.14,
      metalness: 0.68,
      clearcoat: 0.85,
      clearcoatRoughness: 0.18,
      reflectivity: 0.9
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(1380, -0.14, 0);
    group.add(water);

    // Concrete seawall along Biscayne Bay waterfront (x = 278)
    const seawallGeo = new THREE.BoxGeometry(6, 1.8, 1800);
    const seawallMat = new THREE.MeshStandardMaterial({
      map: textures.concreteColor,
      normalMap: textures.concreteNormal,
      roughnessMap: textures.concreteRoughness,
      color: '#7a8391',
      roughness: 0.82
    });
    const seawall = new THREE.Mesh(seawallGeo, seawallMat);
    seawall.position.set(278, -0.5, 0);
    group.add(seawall);

    return group;
  }

  private buildRoadRibbon(
    samples: readonly TrackSample[],
    textures: RealCityTextures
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

      const lx = sp.point.x - sp.right.x * hw;
      const ly = sp.point.y - sp.right.y * hw;
      const lz = sp.point.z - sp.right.z * hw;

      const rx = sp.point.x + sp.right.x * hw;
      const ry = sp.point.y + sp.right.y * hw;
      const rz = sp.point.z + sp.right.z * hw;

      positions[base * 3] = lx;
      positions[base * 3 + 1] = ly;
      positions[base * 3 + 2] = lz;
      positions[(base + 1) * 3] = rx;
      positions[(base + 1) * 3 + 1] = ry;
      positions[(base + 1) * 3 + 2] = rz;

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

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mat = new THREE.MeshPhysicalMaterial({
      color: '#4a505d',
      map: textures.asphaltColor,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.asphaltRoughness,
      roughness: 0.68,
      metalness: 0.1,
      clearcoat: 0.2,
      clearcoatRoughness: 0.3
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildRoadMarkingsRibbon(
    samples: readonly TrackSample[],
    textures: RealCityTextures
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
      positions[base * 3 + 1] = sp.point.y + 0.025;
      positions[base * 3 + 2] = sp.point.z - sp.right.z * hw;

      positions[(base + 1) * 3] = sp.point.x + sp.right.x * hw;
      positions[(base + 1) * 3 + 1] = sp.point.y + 0.025;
      positions[(base + 1) * 3 + 2] = sp.point.z + sp.right.z * hw;

      const v = sVal / 18;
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

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({
      map: textures.roadMarkingsAlpha,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    return mesh;
  }

  private buildSidewalkCurbs(
    samples: readonly TrackSample[],
    textures: RealCityTextures
  ): THREE.Group {
    const group = new THREE.Group();
    const n = samples.length;
    const mat = new THREE.MeshStandardMaterial({
      map: textures.concreteColor,
      normalMap: textures.concreteNormal,
      roughnessMap: textures.concreteRoughness,
      color: '#636c7a',
      roughness: 0.85
    });

    for (const side of [-1, 1]) {
      const positions = new Float32Array((n + 1) * 2 * 3);
      const uvs = new Float32Array((n + 1) * 2 * 2);
      const indices: number[] = [];

      for (let i = 0; i <= n; i++) {
        const sp = samples[i % n];
        const sVal = i === n ? samples[n - 1].s + 3 : sp.s;
        const inner = sp.halfWidth + 0.5;
        const outer = sp.halfWidth + 3.2;
        const base = i * 2;

        positions[base * 3] = sp.point.x + sp.right.x * inner * side;
        positions[base * 3 + 1] = sp.point.y + 0.14;
        positions[base * 3 + 2] = sp.point.z + sp.right.z * inner * side;

        positions[(base + 1) * 3] = sp.point.x + sp.right.x * outer * side;
        positions[(base + 1) * 3 + 1] = sp.point.y + 0.14;
        positions[(base + 1) * 3 + 2] = sp.point.z + sp.right.z * outer * side;

        const v = sVal / 6;
        uvs[base * 2] = 0;
        uvs[base * 2 + 1] = v;
        uvs[(base + 1) * 2] = 1;
        uvs[(base + 1) * 2 + 1] = v;

        if (i < n) {
          const a = base;
          const b = base + 1;
          const c = base + 2;
          const d = base + 3;
          if (side > 0) indices.push(a, b, c, b, d, c);
          else indices.push(a, c, b, b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    return group;
  }

  private buildRoadUndersideAndPillars(
    samples: readonly TrackSample[],
    textures: RealCityTextures
  ): THREE.Group {
    const group = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      map: textures.concreteColor,
      normalMap: textures.concreteNormal,
      roughnessMap: textures.concreteRoughness,
      color: '#525965',
      roughness: 0.88
    });

    // Instanced viaduct concrete columns where road is elevated (y > 1.8m)
    const elevatedSamples: TrackSample[] = [];
    for (let i = 0; i < samples.length; i += 14) {
      if (samples[i].point.y > 1.8) elevatedSamples.push(samples[i]);
    }
    if (elevatedSamples.length > 0) {
      const colGeo = new THREE.CylinderGeometry(1.15, 1.35, 1, 10);
      const inst = new THREE.InstancedMesh(colGeo, concreteMat, elevatedSamples.length * 2);
      const dummy = new THREE.Object3D();
      let idx = 0;
      for (const sp of elevatedSamples) {
        const h = sp.point.y + 0.5;
        for (const side of [-1, 1]) {
          const off = sp.halfWidth * 0.65 * side;
          dummy.position.set(
            sp.point.x + sp.right.x * off,
            h * 0.5 - 0.5,
            sp.point.z + sp.right.z * off
          );
          dummy.scale.set(1, h, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(idx++, dummy.matrix);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    }

    return group;
  }

  private buildApexCurbs(
    samples: readonly TrackSample[],
    textures: RealCityTextures
  ): THREE.Mesh | null {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vCount = 0;

    for (let i = 0; i < samples.length; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % samples.length];
      if (Math.abs(s0.curvature) < 0.0045) continue;

      const side = s0.curvature > 0 ? 1 : -1;
      const inOff = s0.halfWidth - 0.9;
      const outOff = s0.halfWidth + 0.35;

      const p0x = s0.point.x + s0.right.x * inOff * side;
      const p0y = s0.point.y + 0.04;
      const p0z = s0.point.z + s0.right.z * inOff * side;

      const p1x = s0.point.x + s0.right.x * outOff * side;
      const p1y = s0.point.y + 0.1;
      const p1z = s0.point.z + s0.right.z * outOff * side;

      const p2x = s1.point.x + s1.right.x * inOff * side;
      const p2y = s1.point.y + 0.04;
      const p2z = s1.point.z + s1.right.z * inOff * side;

      const p3x = s1.point.x + s1.right.x * outOff * side;
      const p3y = s1.point.y + 0.1;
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

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: textures.curbTexture,
      roughness: 0.65,
      metalness: 0.05
    });
    return new THREE.Mesh(geo, mat);
  }

  private buildGuardrails(samples: readonly TrackSample[]): THREE.Group {
    const group = new THREE.Group();
    const n = samples.length;

    const railMat = new THREE.MeshStandardMaterial({
      color: '#252c3a',
      metalness: 0.72,
      roughness: 0.35
    });
    const neonLeftMat = new THREE.MeshBasicMaterial({ color: '#00f0ff' });
    const neonRightMat = new THREE.MeshBasicMaterial({ color: '#ff2a85' });

    for (const side of [-1, 1]) {
      const pos = new Float32Array((n + 1) * 2 * 3);
      const neonPos = new Float32Array((n + 1) * 2 * 3);
      const idx: number[] = [];

      for (let i = 0; i <= n; i++) {
        const sp = samples[i % n];
        const off = (sp.halfWidth + 0.65) * side;
        const bx = sp.point.x + sp.right.x * off;
        const bz = sp.point.z + sp.right.z * off;
        const base = i * 2;

        pos[base * 3] = bx;
        pos[base * 3 + 1] = sp.point.y;
        pos[base * 3 + 2] = bz;
        pos[(base + 1) * 3] = bx;
        pos[(base + 1) * 3 + 1] = sp.point.y + 0.88;
        pos[(base + 1) * 3 + 2] = bz;

        neonPos[base * 3] = bx - sp.right.x * 0.06 * side;
        neonPos[base * 3 + 1] = sp.point.y + 0.66;
        neonPos[base * 3 + 2] = bz - sp.right.z * 0.06 * side;
        neonPos[(base + 1) * 3] = bx - sp.right.x * 0.06 * side;
        neonPos[(base + 1) * 3 + 1] = sp.point.y + 0.78;
        neonPos[(base + 1) * 3 + 2] = bz - sp.right.z * 0.06 * side;

        if (i < n) {
          idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const railMesh = new THREE.Mesh(geo, railMat);
      railMat.side = THREE.DoubleSide;
      group.add(railMesh);

      const nGeo = new THREE.BufferGeometry();
      nGeo.setAttribute('position', new THREE.BufferAttribute(neonPos, 3));
      nGeo.setIndex(idx);
      const nMat = side < 0 ? neonLeftMat : neonRightMat;
      nMat.side = THREE.DoubleSide;
      group.add(new THREE.Mesh(nGeo, nMat));
    }

    return group;
  }

  private buildTunnel(
    samples: readonly TrackSample[],
    textures: RealCityTextures
  ): THREE.Group | null {
    const tunnelSamples = samples.filter((s) => s.inTunnel);
    if (tunnelSamples.length < 4) return null;

    const group = new THREE.Group();
    const archGeo = new THREE.TorusGeometry(12.2, 0.32, 6, 20, Math.PI);
    const archMat = new THREE.MeshBasicMaterial({ color: '#00f0ff' });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: textures.concreteColor,
      normalMap: textures.concreteNormal,
      color: '#252d3c',
      roughness: 0.75,
      side: THREE.DoubleSide
    });

    const step = 6;
    const count = Math.floor(tunnelSamples.length / step);
    const inst = new THREE.InstancedMesh(archGeo, archMat, count);
    const shellGeo = new THREE.TorusGeometry(12.8, 0.85, 6, 20, Math.PI);
    const shellInst = new THREE.InstancedMesh(shellGeo, concreteMat, count);
    const dummy = new THREE.Object3D();

    let idx = 0;
    for (let i = 0; i < tunnelSamples.length && idx < count; i += step) {
      const sp = tunnelSamples[i];
      const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      dummy.position.set(sp.point.x, sp.point.y, sp.point.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 0.78, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      shellInst.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
    inst.instanceMatrix.needsUpdate = true;
    shellInst.instanceMatrix.needsUpdate = true;
    group.add(shellInst, inst);

    return group;
  }

  private buildStartFinishGantry(
    start: TrackSample,
    textures: RealCityTextures
  ): THREE.Group {
    const group = new THREE.Group();
    const yaw = Math.atan2(-start.tangent.x, -start.tangent.z);
    group.position.set(start.point.x, start.point.y, start.point.z);
    group.rotation.y = yaw;

    const w = start.halfWidth * 2 + 2.5;
    const postMat = new THREE.MeshStandardMaterial({
      color: '#1e2636',
      metalness: 0.8,
      roughness: 0.3
    });
    const postGeo = new THREE.BoxGeometry(0.9, 9.2, 0.9);
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(-w * 0.5, 4.6, 0);
    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(w * 0.5, 4.6, 0);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 2.2, 1.1), postMat);
    beam.position.set(0, 8.6, 0);

    const signMat = new THREE.MeshBasicMaterial({
      map: textures.neonSignTextures[0]
    });
    const frontSign = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, 1.9), signMat);
    frontSign.position.set(0, 8.6, 0.58);
    const backSign = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, 1.9), signMat);
    backSign.position.set(0, 8.6, -0.58);
    backSign.rotation.y = Math.PI;

    const stripMat = new THREE.MeshBasicMaterial({ color: '#00f0ff' });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.18, 1.2), stripMat);
    strip.position.set(0, 7.45, 0);

    group.add(leftPost, rightPost, beam, frontSign, backSign, strip);
    return group;
  }

  private buildHighwayGantries(
    track: Track,
    textures: RealCityTextures
  ): THREE.Group {
    const group = new THREE.Group();
    const totalLen = track.getTotalLength();
    const fracs = [0.22, 0.52, 0.78];

    const frameMat = new THREE.MeshStandardMaterial({
      color: '#283142',
      metalness: 0.75,
      roughness: 0.35
    });

    fracs.forEach((f, i) => {
      const sp = track.sampleByDistance(totalLen * f);
      const g = new THREE.Group();
      const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      g.position.set(sp.point.x, sp.point.y, sp.point.z);
      g.rotation.y = yaw;

      const w = sp.halfWidth * 2 + 2.4;
      const pGeo = new THREE.BoxGeometry(0.65, 8.4, 0.65);
      const lp = new THREE.Mesh(pGeo, frameMat);
      lp.position.set(-w * 0.5, 4.2, 0);
      const rp = new THREE.Mesh(pGeo, frameMat);
      rp.position.set(w * 0.5, 4.2, 0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.55, 0.65), frameMat);
      beam.position.set(0, 8.2, 0);

      const signTex =
        textures.neonSignTextures[(i + 1) % textures.neonSignTextures.length];
      const signMat = new THREE.MeshBasicMaterial({
        map: signTex,
        side: THREE.DoubleSide
      });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 2.2), signMat);
      sign.position.set(0, 8.2, 0.38);

      g.add(lp, rp, beam, sign);
      group.add(g);
    });

    return group;
  }

  private buildGates(track: Track): THREE.Group {
    const group = new THREE.Group();
    const trapMat = new THREE.MeshBasicMaterial({
      color: '#ffb800',
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    for (const trap of track.getSpeedTraps()) {
      const g = new THREE.Group();
      const yaw = Math.atan2(-trap.tangent.x, -trap.tangent.z);
      g.position.set(trap.point.x, trap.point.y, trap.point.z);
      g.rotation.y = yaw;

      const bar = new THREE.Mesh(new THREE.PlaneGeometry(22, 0.65), trapMat);
      bar.position.set(0, 5.5, 0);
      g.add(bar);
      group.add(g);
    }

    return group;
  }

  private buildOSMBuildings(
    track: Track,
    textures: RealCityTextures,
    quality: QualityLevel,
    osmData: OSMMapData | null
  ): THREE.Group {
    const group = new THREE.Group();
    const archBuckets: Record<
      OSMBuilding['arch'],
      THREE.BufferGeometry[]
    > = {
      glass_tower: [],
      neon_commercial: [],
      waterfront_condo: [],
      concrete_midrise: []
    };

    const crownGeosCyan: THREE.BufferGeometry[] = [];
    const crownGeosMagenta: THREE.BufferGeometry[] = [];

    const maxBuildings =
      quality === 'low' ? 180 : quality === 'medium' ? 320 : 450;

    if (osmData && Array.isArray(osmData.buildings) && osmData.buildings.length > 0) {
      let placed = 0;
      for (const b of osmData.buildings) {
        if (placed >= maxBuildings) break;

        // Keep Biscayne Bay water clear (x > 272)
        if (b.cx > 268) continue;

        // Check center & polygon vertices against track corridor
        const centerSample = track.sampleAt(b.cx, b.cz);
        if (Math.abs(centerSample.lateralOffset) < centerSample.halfWidth + 10) {
          continue;
        }

        let hitsRoad = false;
        for (const [px, pz] of b.pts) {
          const sp = track.sampleAt(px, pz);
          if (Math.abs(sp.lateralOffset) < sp.halfWidth + 5.5) {
            hitsRoad = true;
            break;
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

        // Normalize UVs in real architectural meters (1 tile ~ 24m wide x 28m tall)
        // Roof faces (normal.y > 0.7) map to dark parapet strip at bottom edge
        const pos = extrude.getAttribute('position');
        const nrm = extrude.getAttribute('normal');
        const uv = extrude.getAttribute('uv');
        if (pos && uv) {
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i);
            const vy = pos.getY(i);
            const vz = pos.getZ(i);
            const ny = nrm ? nrm.getY(i) : 0;
            if (ny > 0.75) {
              uv.setXY(i, 0.02, 0.02);
            } else {
              const horiz = Math.abs(nrm ? nrm.getX(i) : 0) > 0.7 ? vz : vx;
              uv.setXY(i, horiz / 24, vy / 28);
            }
          }
          uv.needsUpdate = true;
        }

        const nonIdx = extrude.index ? extrude.toNonIndexed() : extrude;
        archBuckets[b.arch].push(nonIdx);
        placed++;

        // Add architectural rooftop mechanical penthouse & subtle parapet glow on tall towers
        if (height > 26) {
          const pentH = Math.min(8, height * 0.1);
          const pent = new THREE.BoxGeometry(10, pentH, 10);
          pent.translate(b.cx, height + pentH * 0.5, b.cz);
          archBuckets.concrete_midrise.push(pent.index ? pent.toNonIndexed() : pent);
        }
        if (height > 54 && placed % 3 === 0) {
          const crown = new THREE.BoxGeometry(14, 0.55, 14);
          crown.translate(b.cx, height + 0.35, b.cz);
          const cNon = crown.index ? crown.toNonIndexed() : crown;
          if (placed % 6 === 0) crownGeosCyan.push(cNon);
          else crownGeosMagenta.push(cNon);
        }
      }
    }

    // Supplement with architectural Brickell/Downtown skyline towers around perimeter if needed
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
      const nonIdx = box.index ? box.toNonIndexed() : box;
      archBuckets[archKeys[i % archKeys.length]].push(nonIdx);
    }

    const archMaterials: Record<OSMBuilding['arch'], THREE.MeshPhysicalMaterial> = {
      glass_tower: new THREE.MeshPhysicalMaterial({
        color: '#b8cce0',
        map: textures.buildingTextures[0],
        emissiveMap: textures.buildingTextures[0],
        emissive: new THREE.Color('#c8deff'),
        emissiveIntensity: 0.75,
        roughness: 0.16,
        metalness: 0.62,
        clearcoat: 0.85
      }),
      neon_commercial: new THREE.MeshPhysicalMaterial({
        color: '#ccd4e0',
        map: textures.buildingTextures[1],
        emissiveMap: textures.buildingTextures[1],
        emissive: new THREE.Color('#ffe0f2'),
        emissiveIntensity: 0.82,
        roughness: 0.28,
        metalness: 0.32
      }),
      waterfront_condo: new THREE.MeshPhysicalMaterial({
        color: '#c8cdd6',
        map: textures.buildingTextures[2],
        emissiveMap: textures.buildingTextures[2],
        emissive: new THREE.Color('#ffe4bd'),
        emissiveIntensity: 0.72,
        roughness: 0.36,
        metalness: 0.25
      }),
      concrete_midrise: new THREE.MeshPhysicalMaterial({
        color: '#adb5c2',
        map: textures.buildingTextures[3],
        normalMap: textures.concreteNormal,
        emissiveMap: textures.buildingTextures[3],
        emissive: new THREE.Color('#d2e2f8'),
        emissiveIntensity: 0.58,
        roughness: 0.55,
        metalness: 0.18
      })
    };

    for (const key of archKeys) {
      const list = archBuckets[key];
      if (list.length === 0) continue;
      const merged = mergeGeometries(list, false);
      if (merged) {
        const mesh = new THREE.Mesh(merged, archMaterials[key]);
        mesh.castShadow = quality === 'high';
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const g of list) g.dispose();
    }

    if (crownGeosCyan.length > 0) {
      const mCyan = mergeGeometries(crownGeosCyan, false);
      if (mCyan) {
        group.add(new THREE.Mesh(mCyan, new THREE.MeshBasicMaterial({ color: '#00f0ff' })));
      }
      crownGeosCyan.forEach((g) => g.dispose());
    }
    if (crownGeosMagenta.length > 0) {
      const mMag = mergeGeometries(crownGeosMagenta, false);
      if (mMag) {
        group.add(new THREE.Mesh(mMag, new THREE.MeshBasicMaterial({ color: '#ff2a85' })));
      }
      crownGeosMagenta.forEach((g) => g.dispose());
    }

    return group;
  }

  private buildStreetlights(
    samples: readonly TrackSample[],
    quality: QualityLevel
  ): THREE.Group {
    const group = new THREE.Group();
    const step = quality === 'low' ? 18 : 12;
    const positions: { x: number; y: number; z: number; yaw: number; side: number }[] = [];

    for (let i = 0; i < samples.length; i += step) {
      const sp = samples[i];
      if (sp.inTunnel) continue;
      const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      for (const side of [-1, 1]) {
        const off = (sp.halfWidth + 1.8) * side;
        positions.push({
          x: sp.point.x + sp.right.x * off,
          y: sp.point.y,
          z: sp.point.z + sp.right.z * off,
          yaw,
          side
        });
      }
    }

    if (positions.length === 0) return group;

    const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 7.6, 6);
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#2b3444',
      metalness: 0.75,
      roughness: 0.35
    });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, positions.length);

    const lampGeo = new THREE.BoxGeometry(0.95, 0.18, 0.36);
    const lampMat = new THREE.MeshBasicMaterial({ color: '#ffe8c2' });
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, positions.length);

    const haloTex = createGlowHaloTexture();
    const haloGeo = new THREE.PlaneGeometry(1.7, 1.7);
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const halos = new THREE.InstancedMesh(haloGeo, haloMat, positions.length);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      dummy.position.set(p.x, p.y + 3.8, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      const armIn = -p.side * 1.1;
      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      const lx = p.x + cos * armIn;
      const lz = p.z - sin * armIn;
      dummy.position.set(lx, p.y + 7.55, lz);
      dummy.updateMatrix();
      lamps.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lx, p.y + 7.35, lz);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.updateMatrix();
      halos.setMatrixAt(i, dummy.matrix);
    }

    poles.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    halos.instanceMatrix.needsUpdate = true;

    // Subtle warm wet-asphalt streetlamp light pools right below each pole
    const poolGeo = new THREE.PlaneGeometry(7.2, 7.2);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      color: '#ffd99e',
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const pools = new THREE.InstancedMesh(poolGeo, poolMat, positions.length);
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const armIn = -p.side * 2.2;
      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      dummy.position.set(p.x + cos * armIn, p.y + 0.035, p.z - sin * armIn);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pools.setMatrixAt(i, dummy.matrix);
    }
    pools.instanceMatrix.needsUpdate = true;

    group.add(poles, lamps, halos, pools);

    return group;
  }

  private buildTrafficSignals(track: Track): THREE.Group {
    const group = new THREE.Group();
    const totalLen = track.getTotalLength();
    const fracs = [0.06, 0.15, 0.34, 0.58, 0.72, 0.88];
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#252c38',
      metalness: 0.8,
      roughness: 0.32
    });
    const housingMat = new THREE.MeshStandardMaterial({
      color: '#181c24',
      roughness: 0.5
    });
    const greenMat = new THREE.MeshBasicMaterial({ color: '#00ff88' });
    const amberMat = new THREE.MeshBasicMaterial({ color: '#ffaa00' });

    for (let i = 0; i < fracs.length; i++) {
      const sp = track.sampleByDistance(totalLen * fracs[i]);
      if (sp.inTunnel || sp.point.y > 2) continue;
      const g = new THREE.Group();
      const yaw = Math.atan2(-sp.tangent.x, -sp.tangent.z);
      g.position.set(sp.point.x, sp.point.y, sp.point.z);
      g.rotation.y = yaw;

      const poleX = sp.halfWidth + 1.4;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7.0, 6), metalMat);
      pole.position.set(poleX, 3.5, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.22, 0.22), metalMat);
      arm.position.set(poleX - 5.2, 6.8, 0);
      g.add(pole, arm);

      for (const offset of [-2.2, -5.8, -9.0]) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 0.42), housingMat);
        box.position.set(poleX + offset, 6.2, 0);
        const lens = new THREE.Mesh(
          new THREE.CircleGeometry(0.14, 10),
          i % 3 === 0 ? amberMat : greenMat
        );
        lens.position.set(poleX + offset, i % 3 === 0 ? 6.2 : 5.88, 0.22);
        g.add(box, lens);
      }
      group.add(g);
    }
    return group;
  }

  private buildMiamiPalms(track: Track, quality: QualityLevel): THREE.Group {
    const group = new THREE.Group();
    const samples = track.getSamples();
    const step = quality === 'low' ? 24 : 14;
    const spots: { x: number; y: number; z: number }[] = [];

    for (let i = 0; i < samples.length; i += step) {
      const sp = samples[i];
      if (sp.point.y > 1.2 || sp.inTunnel) continue;
      // Place palms along Biscayne Blvd waterfront & Bayfront Park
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

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.28, 8.8, 6);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#46382b',
      roughness: 0.92
    });

    // Build 9 arching, drooping palm fronds merged into a single BufferGeometry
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
    const crownGeo = mergeGeometries(frondGeos, false) ?? new THREE.ConeGeometry(2.4, 1.6, 7);
    frondGeos.forEach((g) => g.dispose());
    const crownMat = new THREE.MeshStandardMaterial({
      color: '#1c5c32',
      roughness: 0.76,
      side: THREE.DoubleSide
    });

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
