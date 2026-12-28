import * as THREE from 'three';
import { QualityLevel, TrackSample } from '../types/game';
import { CityTextures } from './ProceduralTextures';
import { Track } from './Track';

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
  grad.addColorStop(0, 'rgba(200, 245, 255, 0.9)');
  grad.addColorStop(0.3, 'rgba(80, 210, 255, 0.42)');
  grad.addColorStop(1, 'rgba(0, 120, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class CityBuilder {
  build(track: Track, textures: CityTextures, quality: QualityLevel): THREE.Group {
    const root = new THREE.Group();
    root.name = 'MidnightBayCity';

    const samples = track.getSamples();
    const count = samples.length;

    // 1. Night Sky Dome Shader
    root.add(this.buildSkyDome());

    // 2. Shimmering Dark Bay Water + Downtown Quayside Deck
    root.add(this.buildWaterAndQuayside());

    // 3. Continuous Wet-Asphalt Road Ribbon + Elevated Roadbed Skirt
    root.add(this.buildRoadRibbon(samples, textures));
    root.add(this.buildRoadUnderside(samples));

    // 4. Viaduct Support Pillars
    root.add(this.buildViaductPillars(samples));

    // 5. Red/White Apex Curbs on Curves
    const curbs = this.buildApexCurbs(samples, textures);
    if (curbs) root.add(curbs);

    // 6. Glowing Neon Guardrail Barriers
    root.add(this.buildGuardrails(samples));

    // 7. Tunnel Shell & LED Tunnel Arches
    const tunnelGroup = this.buildTunnel(samples);
    if (tunnelGroup) root.add(tunnelGroup);

    // 8. Start/Finish Neon Arch & Overhead Highway Sign Gantries
    root.add(this.buildStartFinishGantry(samples[0], textures));
    root.add(this.buildHighwayGantries(track, textures));

    // 9. Translucent Speed Trap & Checkpoint Gates
    root.add(this.buildGates(track));

    // 10. InstancedMesh Neon Skyline (350+ skyscrapers)
    root.add(this.buildSkyline(track, textures, quality));

    // 11. InstancedMesh Streetlights (emissive heads + halo sprites, no extra PointLights)
    root.add(this.buildStreetlights(samples, quality));

    // 12. Waterfront Palms & Harbor Shipping Containers
    root.add(this.buildWaterfrontProps(track, quality));

    return root;
  }

  private buildSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(2200, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#02040a') },
        uMidColor: { value: new THREE.Color('#081024') },
        uHorizonColor: { value: new THREE.Color('#14193a') },
        uGlowColor: { value: new THREE.Color('#00486e') }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGlowColor;
        varying vec3 vWorldPos;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.28, 0.85, h));

          // Subtle cyan/magenta city horizon haze
          float az = atan(dir.z, dir.x);
          float cityBand = exp(-h * 14.0) * (0.55 + 0.45 * sin(az * 3.0 + 0.8));
          col += uGlowColor * cityBand * 0.42;

          // Crisp stars above horizon
          if (h > 0.08) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.35) * 160.0);
            float s = hash(starUv);
            if (s > 0.994) {
              float tw = (s - 0.994) / 0.006;
              col += vec3(0.75, 0.88, 1.0) * tw * smoothstep(0.08, 0.35, h) * 0.85;
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -10;
    return mesh;
  }

  private buildWaterAndQuayside(): THREE.Group {
    const group = new THREE.Group();

    const waterGeo = new THREE.PlaneGeometry(4200, 4200);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#030b16',
      roughness: 0.14,
      metalness: 0.78,
      emissive: '#020914',
      emissiveIntensity: 0.35
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = -2.1;
    group.add(water);

    // Downtown concrete island platform beneath main city core
    const quayGeo = new THREE.BoxGeometry(720, 2.2, 820);
    const quayMat = new THREE.MeshStandardMaterial({
      color: '#090c14',
      roughness: 0.85,
      metalness: 0.1
    });
    const quay = new THREE.Mesh(quayGeo, quayMat);
    quay.position.set(-100, -1.45, -10);
    group.add(quay);

    return group;
  }

  private buildRoadRibbon(
    samples: readonly TrackSample[],
    textures: CityTextures
  ): THREE.Mesh {
    const n = samples.length;
    const positions = new Float32Array((n + 1) * 2 * 3);
    const normals = new Float32Array((n + 1) * 2 * 3);
    const uvs = new Float32Array((n + 1) * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const hw = s.halfWidth;
      const vCoord = (i === n ? samples[n - 1].s + 2.8 : s.s) / 14;

      const lx = s.point.x - s.right.x * hw;
      const ly = s.point.y;
      const lz = s.point.z - s.right.z * hw;

      const rx = s.point.x + s.right.x * hw;
      const ry = s.point.y;
      const rz = s.point.z + s.right.z * hw;

      const vIdx = i * 2;
      positions[vIdx * 3] = lx;
      positions[vIdx * 3 + 1] = ly;
      positions[vIdx * 3 + 2] = lz;

      positions[(vIdx + 1) * 3] = rx;
      positions[(vIdx + 1) * 3 + 1] = ry;
      positions[(vIdx + 1) * 3 + 2] = rz;

      normals[vIdx * 3] = s.normal.x;
      normals[vIdx * 3 + 1] = s.normal.y;
      normals[vIdx * 3 + 2] = s.normal.z;

      normals[(vIdx + 1) * 3] = s.normal.x;
      normals[(vIdx + 1) * 3 + 1] = s.normal.y;
      normals[(vIdx + 1) * 3 + 2] = s.normal.z;

      uvs[vIdx * 2] = 0;
      uvs[vIdx * 2 + 1] = vCoord;

      uvs[(vIdx + 1) * 2] = 1;
      uvs[(vIdx + 1) * 2 + 1] = vCoord;

      if (i < n) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mat = new THREE.MeshStandardMaterial({
      map: textures.asphaltColor,
      roughnessMap: textures.asphaltRoughness,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 1.0,
      metalness: 0.14
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildRoadUnderside(samples: readonly TrackSample[]): THREE.Mesh {
    const n = samples.length;
    const positions = new Float32Array((n + 1) * 2 * 3);
    const indices: number[] = [];

    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const hw = s.halfWidth + 1.25;
      const y = s.point.y - 0.55;

      const vIdx = i * 2;
      positions[vIdx * 3] = s.point.x - s.right.x * hw;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = s.point.z - s.right.z * hw;

      positions[(vIdx + 1) * 3] = s.point.x + s.right.x * hw;
      positions[(vIdx + 1) * 3 + 1] = y;
      positions[(vIdx + 1) * 3 + 2] = s.point.z + s.right.z * hw;

      if (i < n) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        // Double-sided deck slab
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: '#111622',
      roughness: 0.85,
      metalness: 0.2,
      side: THREE.DoubleSide
    });
    return new THREE.Mesh(geo, mat);
  }

  private buildViaductPillars(samples: readonly TrackSample[]): THREE.InstancedMesh {
    const pillarSamples: TrackSample[] = [];
    for (let i = 0; i < samples.length; i += 10) {
      if (samples[i].point.y > 1.6) {
        pillarSamples.push(samples[i]);
      }
    }

    const geo = new THREE.BoxGeometry(2.6, 1, 2.6);
    const mat = new THREE.MeshStandardMaterial({
      color: '#161b28',
      roughness: 0.82,
      metalness: 0.15
    });

    const mesh = new THREE.InstancedMesh(
      geo,
      mat,
      Math.max(1, pillarSamples.length * 2)
    );
    const dummy = new THREE.Object3D();
    let idx = 0;

    for (const s of pillarSamples) {
      const h = s.point.y + 2.5;
      for (const side of [-1, 1]) {
        const lat = side * (s.halfWidth * 0.65);
        dummy.position.set(
          s.point.x + s.right.x * lat,
          s.point.y - 0.55 - h * 0.5,
          s.point.z + s.right.z * lat
        );
        dummy.rotation.set(0, Math.atan2(-s.tangent.x, -s.tangent.z), 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    mesh.count = idx;
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }

  private buildApexCurbs(
    samples: readonly TrackSample[],
    textures: CityTextures
  ): THREE.Mesh | null {
    const n = samples.length;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertOffset = 0;

    const pushCurbStrip = (side: -1 | 1, startIdx: number, endIdx: number) => {
      const len = endIdx - startIdx + 1;
      for (let k = 0; k < len; k++) {
        const s = samples[(startIdx + k) % n];
        const innerLat = side * (s.halfWidth - 0.9);
        const outerLat = side * (s.halfWidth + 0.15);
        const y = s.point.y + 0.025;
        const vCoord = k * 0.55;

        const p0x = s.point.x + s.right.x * innerLat;
        const p0z = s.point.z + s.right.z * innerLat;
        const p1x = s.point.x + s.right.x * outerLat;
        const p1z = s.point.z + s.right.z * outerLat;

        if (side === 1) {
          positions.push(p0x, y, p0z, p1x, y, p1z);
        } else {
          positions.push(p1x, y, p1z, p0x, y, p0z);
        }
        normals.push(0, 1, 0, 0, 1, 0);
        uvs.push(0, vCoord, 1, vCoord);

        if (k < len - 1) {
          const a = vertOffset + k * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
      }
      vertOffset += len * 2;
    };

    // Detect curved spans
    const threshold = 0.0042;
    for (const side of [-1, 1] as const) {
      let inSpan = false;
      let spanStart = 0;
      for (let i = 0; i < n; i++) {
        const curv = samples[i].curvature;
        const active =
          (side === 1 && curv > threshold) || (side === -1 && curv < -threshold);
        if (active && !inSpan) {
          inSpan = true;
          spanStart = i;
        } else if (!active && inSpan) {
          inSpan = false;
          if (i - spanStart >= 3) {
            pushCurbStrip(side, spanStart, i);
          }
        }
      }
      if (inSpan && n - 1 - spanStart >= 3) {
        pushCurbStrip(side, spanStart, n - 1);
      }
    }

    if (indices.length === 0) return null;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mat = new THREE.MeshStandardMaterial({
      map: textures.curbTexture,
      roughness: 0.45,
      metalness: 0.08
    });
    return new THREE.Mesh(geo, mat);
  }

  private buildGuardrails(samples: readonly TrackSample[]): THREE.Group {
    const group = new THREE.Group();
    const n = samples.length;

    const railPos: number[] = [];
    const railIdx: number[] = [];
    const neonPos: number[] = [];
    const neonColors: number[] = [];
    const neonIdx: number[] = [];

    let rVert = 0;
    let nVert = 0;

    const cCyan = new THREE.Color('#00f0ff');
    const cMag = new THREE.Color('#ff2a85');

    for (const side of [-1, 1] as const) {
      const col = side === -1 ? cCyan : cMag;
      const baseRailV = rVert;
      const baseNeonV = nVert;

      for (let i = 0; i <= n; i++) {
        const s = samples[i % n];
        const lat = side * (s.halfWidth + 1.15);
        const bx = s.point.x + s.right.x * lat;
        const by = s.point.y;
        const bz = s.point.z + s.right.z * lat;

        // Barrier wall (0m to 0.92m)
        railPos.push(bx, by - 0.15, bz, bx, by + 0.92, bz);
        rVert += 2;

        // Glowing neon strip along top of barrier (0.78m to 0.90m)
        const inset = side * (s.halfWidth + 1.09);
        const nx = s.point.x + s.right.x * inset;
        const nz = s.point.z + s.right.z * inset;
        neonPos.push(nx, by + 0.76, nz, nx, by + 0.88, nz);
        neonColors.push(col.r, col.g, col.b, col.r, col.g, col.b);
        nVert += 2;

        if (i < n) {
          const ra = baseRailV + i * 2;
          railIdx.push(ra, ra + 1, ra + 2, ra + 1, ra + 3, ra + 2);

          const na = baseNeonV + i * 2;
          neonIdx.push(na, na + 1, na + 2, na + 1, na + 3, na + 2);
        }
      }
    }

    const railGeo = new THREE.BufferGeometry();
    railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
    railGeo.setIndex(railIdx);
    railGeo.computeVertexNormals();
    const railMat = new THREE.MeshStandardMaterial({
      color: '#1b2230',
      roughness: 0.5,
      metalness: 0.65,
      side: THREE.DoubleSide
    });
    group.add(new THREE.Mesh(railGeo, railMat));

    const neonGeo = new THREE.BufferGeometry();
    neonGeo.setAttribute('position', new THREE.Float32BufferAttribute(neonPos, 3));
    neonGeo.setAttribute('color', new THREE.Float32BufferAttribute(neonColors, 3));
    neonGeo.setIndex(neonIdx);
    const neonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide
    });
    group.add(new THREE.Mesh(neonGeo, neonMat));

    return group;
  }

  private buildTunnel(samples: readonly TrackSample[]): THREE.Group | null {
    const tunnelIndices: number[] = [];
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].inTunnel) tunnelIndices.push(i);
    }
    if (tunnelIndices.length < 4) return null;

    const group = new THREE.Group();
    const positions: number[] = [];
    const indices: number[] = [];
    const archSteps = 7;
    let vOff = 0;

    // Build contiguous tunnel shell
    for (let k = 0; k < tunnelIndices.length; k++) {
      const s = samples[tunnelIndices[k]];
      const rx = s.halfWidth + 1.4;
      const ry = 7.4;

      for (let a = 0; a <= archSteps; a++) {
        const theta = (a / archSteps) * Math.PI;
        const lat = -Math.cos(theta) * rx;
        const h = Math.sin(theta) * ry;
        positions.push(
          s.point.x + s.right.x * lat,
          s.point.y + h,
          s.point.z + s.right.z * lat
        );
      }

      if (k < tunnelIndices.length - 1 && tunnelIndices[k + 1] === tunnelIndices[k] + 1) {
        const rowA = vOff + k * (archSteps + 1);
        const rowB = rowA + (archSteps + 1);
        for (let a = 0; a < archSteps; a++) {
          indices.push(rowA + a, rowB + a, rowA + a + 1);
          indices.push(rowA + a + 1, rowB + a, rowB + a + 1);
        }
      }
    }

    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    shellGeo.setIndex(indices);
    shellGeo.computeVertexNormals();
    const shellMat = new THREE.MeshStandardMaterial({
      color: '#0b0e17',
      roughness: 0.72,
      metalness: 0.35,
      side: THREE.DoubleSide
    });
    group.add(new THREE.Mesh(shellGeo, shellMat));

    // LED Tunnel Arches (InstancedMesh)
    const archSamples: TrackSample[] = [];
    for (let k = 0; k < tunnelIndices.length; k += 5) {
      archSamples.push(samples[tunnelIndices[k]]);
    }

    const torusGeo = new THREE.TorusGeometry(1, 0.04, 6, 20, Math.PI);
    const archMat = new THREE.MeshBasicMaterial({ color: '#00f0ff' });
    const arches = new THREE.InstancedMesh(torusGeo, archMat, archSamples.length);
    const dummy = new THREE.Object3D();
    const c1 = new THREE.Color('#00f0ff');
    const c2 = new THREE.Color('#ff2a85');

    for (let i = 0; i < archSamples.length; i++) {
      const s = archSamples[i];
      dummy.position.set(s.point.x, s.point.y, s.point.z);
      dummy.rotation.set(0, Math.atan2(-s.tangent.x, -s.tangent.z), 0);
      dummy.scale.set(s.halfWidth + 1.0, 6.8, 1);
      dummy.updateMatrix();
      arches.setMatrixAt(i, dummy.matrix);
      arches.setColorAt(i, i % 2 === 0 ? c1 : c2);
    }
    arches.instanceMatrix.needsUpdate = true;
    if (arches.instanceColor) arches.instanceColor.needsUpdate = true;
    group.add(arches);

    return group;
  }

  private buildStartFinishGantry(
    startSample: TrackSample,
    textures: CityTextures
  ): THREE.Group {
    const g = new THREE.Group();
    const span = startSample.halfWidth * 2 + 2.8;
    const height = 8.4;

    g.position.set(startSample.point.x, startSample.point.y, startSample.point.z);
    g.rotation.y = Math.atan2(-startSample.tangent.x, -startSample.tangent.z);

    const frameMat = new THREE.MeshStandardMaterial({
      color: '#181e2c',
      roughness: 0.4,
      metalness: 0.8
    });

    // Left & right pillars + top beam
    const pillarGeo = new THREE.BoxGeometry(0.9, height, 1.1);
    const leftP = new THREE.Mesh(pillarGeo, frameMat);
    leftP.position.set(-span * 0.5, height * 0.5, 0);
    const rightP = new THREE.Mesh(pillarGeo, frameMat);
    rightP.position.set(span * 0.5, height * 0.5, 0);

    const beamGeo = new THREE.BoxGeometry(span + 1.4, 2.2, 1.3);
    const beam = new THREE.Mesh(beamGeo, frameMat);
    beam.position.set(0, height - 0.8, 0);
    g.add(leftP, rightP, beam);

    // Glowing cyan/magenta sign banner
    const signGeo = new THREE.PlaneGeometry(span * 0.72, 2.4);
    const signMat = new THREE.MeshBasicMaterial({
      map: textures.neonSignTextures[0],
      side: THREE.DoubleSide
    });
    const signFront = new THREE.Mesh(signGeo, signMat);
    signFront.position.set(0, height - 0.8, 0.68);
    const signBack = new THREE.Mesh(signGeo, signMat);
    signBack.position.set(0, height - 0.8, -0.68);
    signBack.rotation.y = Math.PI;
    g.add(signFront, signBack);

    // Checkered start line strip on asphalt
    const lineGeo = new THREE.PlaneGeometry(startSample.halfWidth * 2 - 0.4, 1.8);
    lineGeo.rotateX(-Math.PI / 2);
    const lineMat = new THREE.MeshBasicMaterial({
      color: '#00f0ff',
      transparent: true,
      opacity: 0.65
    });
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.position.set(0, 0.03, 0);
    g.add(line);

    return g;
  }

  private buildHighwayGantries(
    track: Track,
    textures: CityTextures
  ): THREE.Group {
    const group = new THREE.Group();
    const total = track.getTotalLength();
    const specs = [
      { frac: 0.16, texIdx: 1 },
      { frac: 0.31, texIdx: 2 },
      { frac: 0.78, texIdx: 3 }
    ];

    const steelMat = new THREE.MeshStandardMaterial({
      color: '#1b2230',
      roughness: 0.45,
      metalness: 0.75
    });

    for (const sp of specs) {
      const s = track.sampleByDistance(sp.frac * total);
      const span = s.halfWidth * 2 + 2.6;
      const h = 7.6;

      const g = new THREE.Group();
      g.position.set(s.point.x, s.point.y, s.point.z);
      g.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);

      const postGeo = new THREE.BoxGeometry(0.65, h, 0.65);
      const lPost = new THREE.Mesh(postGeo, steelMat);
      lPost.position.set(-span * 0.5, h * 0.5, 0);
      const rPost = new THREE.Mesh(postGeo, steelMat);
      rPost.position.set(span * 0.5, h * 0.5, 0);

      const crossGeo = new THREE.BoxGeometry(span + 0.8, 0.55, 0.65);
      const cross = new THREE.Mesh(crossGeo, steelMat);
      cross.position.set(0, h - 0.3, 0);

      const signGeo = new THREE.PlaneGeometry(11.5, 2.8);
      const signMat = new THREE.MeshBasicMaterial({
        map: textures.neonSignTextures[sp.texIdx],
        side: THREE.DoubleSide
      });
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(0, h - 0.3, 0.38);

      g.add(lPost, rPost, cross, sign);
      group.add(g);
    }

    return group;
  }

  private buildGates(track: Track): THREE.Group {
    const group = new THREE.Group();
    const traps = track.getSpeedTraps();
    const cps = track.getCheckpoints();

    const pillarGeo = new THREE.BoxGeometry(0.45, 5.8, 0.45);
    const trapMat = new THREE.MeshBasicMaterial({
      color: '#ff2a85',
      transparent: true,
      opacity: 0.45
    });
    const cpMat = new THREE.MeshBasicMaterial({
      color: '#00f0ff',
      transparent: true,
      opacity: 0.34
    });

    const trapMesh = new THREE.InstancedMesh(pillarGeo, trapMat, traps.length * 2);
    const cpMesh = new THREE.InstancedMesh(pillarGeo, cpMat, cps.length * 2);
    const dummy = new THREE.Object3D();

    let tIdx = 0;
    for (const trap of traps) {
      const smp = track.sampleByDistance(trap.s);
      const yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
      for (const side of [-1, 1]) {
        const lat = side * (smp.halfWidth - 0.35);
        dummy.position.set(
          smp.point.x + smp.right.x * lat,
          smp.point.y + 2.9,
          smp.point.z + smp.right.z * lat
        );
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        trapMesh.setMatrixAt(tIdx++, dummy.matrix);
      }
    }
    trapMesh.instanceMatrix.needsUpdate = true;

    let cIdx = 0;
    for (const cp of cps) {
      const yaw = Math.atan2(-cp.tangent.x, -cp.tangent.z);
      for (const side of [-1, 1]) {
        const lat = side * (cp.halfWidth - 0.35);
        dummy.position.set(
          cp.point.x + cp.right.x * lat,
          cp.point.y + 2.9,
          cp.point.z + cp.right.z * lat
        );
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cpMesh.setMatrixAt(cIdx++, dummy.matrix);
      }
    }
    cpMesh.instanceMatrix.needsUpdate = true;

    group.add(trapMesh, cpMesh);
    return group;
  }

  private buildSkyline(
    track: Track,
    textures: CityTextures,
    quality: QualityLevel
  ): THREE.Group {
    const group = new THREE.Group();
    const rand = seededRand(42098);

    const targetCount = quality === 'low' ? 210 : quality === 'medium' ? 320 : 420;
    const perStyleCap = Math.ceil(targetCount / 4) + 12;

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const styleMeshes = textures.buildingTextures.map((tex) => {
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.92,
        roughness: 0.45,
        metalness: 0.35
      });
      return new THREE.InstancedMesh(boxGeo, mat, perStyleCap);
    });

    const trimGeo = new THREE.BoxGeometry(1.02, 0.75, 1.02);
    const trimMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const trimMesh = new THREE.InstancedMesh(trimGeo, trimMat, targetCount + 20);
    const trimColors = [
      new THREE.Color('#00f0ff'),
      new THREE.Color('#ff2a85'),
      new THREE.Color('#ffaa22'),
      new THREE.Color('#38bdf8')
    ];

    const counts = [0, 0, 0, 0];
    let trimCount = 0;
    let placed = 0;
    let attempts = 0;
    const dummy = new THREE.Object3D();

    while (placed < targetCount && attempts < targetCount * 14) {
      attempts++;
      const bx = (rand() - 0.5) * 1480;
      const bz = (rand() - 0.5) * 1380;

      const bw = 16 + rand() * 24;
      const bd = 16 + rand() * 24;
      const halfDiag = Math.hypot(bw, bd) * 0.5;

      const smp = track.sampleAt(bx, bz);
      const dist = Math.hypot(bx - smp.point.x, bz - smp.point.z);
      if (dist < smp.halfWidth + halfDiag + 11) continue;

      // Taller towers near downtown core, mid-rise near harbor
      const coreFactor = Math.max(0, 1 - Math.hypot(bx + 40, bz) / 720);
      const bh = 32 + rand() * (65 + coreFactor * 95);
      const baseY = -2.2;

      const styleIdx = Math.floor(rand() * 4);
      if (counts[styleIdx] >= perStyleCap) continue;

      dummy.position.set(bx, baseY + bh * 0.5, bz);
      dummy.rotation.set(0, (Math.floor(rand() * 4) * Math.PI) / 2, 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      styleMeshes[styleIdx].setMatrixAt(counts[styleIdx]++, dummy.matrix);

      // Rooftop neon trim bar on 65% of skyscrapers
      if (rand() < 0.65 && trimCount < trimMesh.count) {
        dummy.position.set(bx, baseY + bh - 0.6, bz);
        dummy.scale.set(bw, 1, bd);
        dummy.updateMatrix();
        trimMesh.setMatrixAt(trimCount, dummy.matrix);
        trimMesh.setColorAt(trimCount, trimColors[styleIdx]);
        trimCount++;
      }

      placed++;
    }

    for (let i = 0; i < 4; i++) {
      styleMeshes[i].count = counts[i];
      styleMeshes[i].instanceMatrix.needsUpdate = true;
      group.add(styleMeshes[i]);
    }
    trimMesh.count = trimCount;
    trimMesh.instanceMatrix.needsUpdate = true;
    if (trimMesh.instanceColor) trimMesh.instanceColor.needsUpdate = true;
    group.add(trimMesh);

    return group;
  }

  private buildStreetlights(
    samples: readonly TrackSample[],
    quality: QualityLevel
  ): THREE.Group {
    const group = new THREE.Group();
    const step = quality === 'low' ? 18 : 12; // ~35m spacing at 1200 LUT (~2.8m/step)

    const poleSamples: { s: TrackSample; side: -1 | 1 }[] = [];
    for (let i = 0; i < samples.length; i += step) {
      const s = samples[i];
      if (s.inTunnel) continue;
      poleSamples.push({ s, side: -1 });
      if (quality !== 'low') {
        poleSamples.push({ s, side: 1 });
      }
    }

    if (poleSamples.length === 0) return group;

    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.4, 6);
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#222a38',
      roughness: 0.5,
      metalness: 0.75
    });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleSamples.length);

    const headGeo = new THREE.BoxGeometry(0.95, 0.18, 0.45);
    const headMat = new THREE.MeshBasicMaterial({ color: '#d8f6ff' });
    const heads = new THREE.InstancedMesh(headGeo, headMat, poleSamples.length);

    const haloTex = createGlowHaloTexture();
    const haloGeo = new THREE.PlaneGeometry(3.6, 3.6);
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const halos = new THREE.InstancedMesh(haloGeo, haloMat, poleSamples.length);

    const dummy = new THREE.Object3D();

    for (let i = 0; i < poleSamples.length; i++) {
      const { s, side } = poleSamples[i];
      const lat = side * (s.halfWidth + 1.45);
      const px = s.point.x + s.right.x * lat;
      const py = s.point.y;
      const pz = s.point.z + s.right.z * lat;
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);

      dummy.position.set(px, py + 3.2, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      // Lamp head leans slightly inward toward road
      const inward = -side * 0.65;
      const hx = px + s.right.x * inward;
      const hy = py + 6.35;
      const hz = pz + s.right.z * inward;

      dummy.position.set(hx, hy, hz);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);

      dummy.position.set(hx, hy - 0.15, hz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      halos.setMatrixAt(i, dummy.matrix);
    }

    poles.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    halos.instanceMatrix.needsUpdate = true;

    group.add(poles, heads);
    if (quality !== 'low') {
      group.add(halos);
    } else {
      haloTex.dispose();
    }

    return group;
  }

  private buildWaterfrontProps(track: Track, quality: QualityLevel): THREE.Group {
    const group = new THREE.Group();
    const rand = seededRand(9817);

    // Waterfront Palms along low-elevation coastal road edges
    const palmCount = quality === 'low' ? 36 : quality === 'medium' ? 64 : 90;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 7.5, 6);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#3a2b24',
      roughness: 0.9
    });
    const frondGeo = new THREE.ConeGeometry(2.6, 2.2, 6);
    const frondMat = new THREE.MeshStandardMaterial({
      color: '#0e3c2e',
      roughness: 0.75,
      emissive: '#041a18',
      emissiveIntensity: 0.4
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCount);
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmCount);
    const dummy = new THREE.Object3D();

    let pIdx = 0;
    let tries = 0;
    const samples = track.getSamples();
    while (pIdx < palmCount && tries < palmCount * 6) {
      tries++;
      const s = samples[Math.floor(rand() * samples.length)];
      if (s.point.y > 1.2 || s.inTunnel) continue;
      const side = rand() > 0.5 ? 1 : -1;
      const lat = side * (s.halfWidth + 4.2 + rand() * 3.5);
      const px = s.point.x + s.right.x * lat;
      const pz = s.point.z + s.right.z * lat;

      // Ensure not overlapping another road section
      const check = track.sampleAt(px, pz);
      if (Math.abs(check.lateralOffset) < check.halfWidth + 3.2) continue;

      const scale = 0.85 + rand() * 0.45;
      dummy.position.set(px, s.point.y + 3.5 * scale, pz);
      dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(pIdx, dummy.matrix);

      dummy.position.set(px, s.point.y + 7.2 * scale, pz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      fronds.setMatrixAt(pIdx, dummy.matrix);
      pIdx++;
    }
    trunks.count = pIdx;
    fronds.count = pIdx;
    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    group.add(trunks, fronds);

    // Harbor Shipping Containers (East Harbor sector around x: 280..620, z: -320..260)
    const containerCap = quality === 'low' ? 32 : 68;
    const contGeo = new THREE.BoxGeometry(12, 2.9, 2.6);
    const contMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.65,
      metalness: 0.35
    });
    const containers = new THREE.InstancedMesh(contGeo, contMat, containerCap);
    const palette = [
      new THREE.Color('#c92a2a'),
      new THREE.Color('#1864ab'),
      new THREE.Color('#d9480f'),
      new THREE.Color('#087f5b'),
      new THREE.Color('#343a40')
    ];

    let cIdx = 0;
    let cTries = 0;
    while (cIdx < containerCap && cTries < containerCap * 8) {
      cTries++;
      const cx = 310 + rand() * 300;
      const cz = -300 + rand() * 520;
      const smp = track.sampleAt(cx, cz);
      if (Math.abs(smp.lateralOffset) < smp.halfWidth + 10) continue;

      const stack = Math.floor(rand() * 2);
      dummy.position.set(cx, -0.6 + stack * 2.95, cz);
      dummy.rotation.set(0, rand() > 0.5 ? 0 : Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      containers.setMatrixAt(cIdx, dummy.matrix);
      containers.setColorAt(cIdx, palette[Math.floor(rand() * palette.length)]);
      cIdx++;
    }
    containers.count = cIdx;
    containers.instanceMatrix.needsUpdate = true;
    if (containers.instanceColor) containers.instanceColor.needsUpdate = true;
    group.add(containers);

    return group;
  }
}
