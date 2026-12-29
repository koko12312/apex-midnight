import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AIRacer } from '../ai/AIRacer';
import { AudioEngine } from '../audio/AudioEngine';
import {
  CAR_ROSTER,
  createDefaultVisuals,
  getCarSpec
} from '../data/cars';
import { EffectsManager } from '../effects/EffectsManager';
import { InputManager } from '../input/InputManager';
import { VehiclePhysics } from '../physics/VehiclePhysics';
import { SaveManager } from '../state/SaveManager';
import {
  CarUpgrades,
  ControlInput,
  GameMode,
  GameSettings,
  QualityLevel,
  VehicleState
} from '../types/game';
import { FinishResultData, HUD, RaceHudData } from '../ui/HUD';
import { MenuAndGarageUI } from '../ui/MenuAndGarageUI';
import {
  CarRig,
  buildProceduralCar
} from '../vehicles/CarMeshBuilder';
import { loadCustomGLBCar } from '../vehicles/GLBCarLoader';
import { GarageFocus, GarageScene } from '../vehicles/GarageScene';
import {
  CityUpdateHandle,
  OSMCityBuilder,
  OSMMapData
} from '../world/OSMCityBuilder';
import { RealCityTextures, createRealCityTextures } from '../world/RealTextures';
import { SpeedTrap, Track } from '../world/Track';
import { TrafficManager } from '../world/TrafficManager';
import { ChaseCamera } from './ChaseCamera';

type EnginePhase =
  | 'menu'
  | 'garage'
  | 'countdown'
  | 'racing'
  | 'paused'
  | 'finished';

const AI_NAMES = [
  'KAZE_R34',
  'VORTEX_99',
  'MIRA_DRIFT',
  'RYU_APEX',
  'SOLARIS_GT'
];

const AI_COLORS = ['#ff2a85', '#ffc400', '#76ff03', '#ff5e1a', '#7b2cbf'];

const DRIFT_DURATION_SEC = 120;
const RACE_LAPS = 3;

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly uiRoot: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly envRT: THREE.WebGLRenderTarget;
  private garageEnvRT: THREE.WebGLRenderTarget | null = null;
  private cityEnvRT: THREE.WebGLRenderTarget | null = null;

  private readonly saveManager: SaveManager;
  private readonly audio: AudioEngine;
  private readonly input: InputManager;
  private readonly chaseCam: ChaseCamera;
  private readonly garageScene: GarageScene;
  private readonly hud: HUD;
  private readonly menuUI: MenuAndGarageUI;

  private textures: RealCityTextures | null = null;
  private osmData: OSMMapData | null = null;
  private osmPromise: Promise<OSMMapData | null> | null = null;
  private track: Track | null = null;
  private raceScene: THREE.Scene | null = null;
  private raceCamera: THREE.PerspectiveCamera | null = null;
  private cityGroup: THREE.Group | null = null;
  private cityHandle: CityUpdateHandle | null = null;
  private cityQuality: QualityLevel | null = null;
  private traffic: TrafficManager | null = null;
  private effects: EffectsManager | null = null;
  private dirLight: THREE.DirectionalLight | null = null;
  private warmLampLight: THREE.PointLight | null = null;
  private coolLampLight: THREE.PointLight | null = null;
  private worldClock = 0;

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private composerScene: THREE.Scene | null = null;
  private composerCamera: THREE.Camera | null = null;

  private garageCarRig: CarRig | null = null;
  private garageLoadToken = 0;

  private playerPhysics: VehiclePhysics | null = null;
  private playerRig: CarRig | null = null;
  private aiRacers: AIRacer[] = [];
  private aiRigs: CarRig[] = [];

  private phase: EnginePhase = 'menu';
  private activeMode: GameMode = 'race';
  private countdownTimer = 0;
  private lastCountdownBeep = -1;
  private raceElapsedMs = 0;
  private lapStartMs = 0;
  private currentLap = 1;
  private hasPassedLapMidpoint = false;
  private playerLapProgressS = 0;
  private playerTotalProgress = 0;
  private bestSessionLapMs: number | null = null;
  private driftTimeLeftSec = DRIFT_DURATION_SEC;

  private speedTrapBannerText: string | null = null;
  private speedTrapBannerTimer = 0;
  private speedTrapCooldowns = new Map<string, number>();

  private minimapPoints: { x: number; z: number }[] = [];
  private checkpointPoints: { x: number; z: number }[] = [];

  private rafId = 0;
  private lastTime = 0;
  private garageCleanup: (() => void) | null = null;
  private actionCleanup: (() => void) | null = null;
  private isMuted = false;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;

    this.saveManager = new SaveManager();
    const settings = this.saveManager.getSettings();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: settings.quality !== 'low',
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.applyQualityToRenderer(settings.quality);

    // Environment reflection maps: RoomEnvironment fallback + custom balanced Miami Night IBL (zero HDRI whiteout!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.cityEnvRT = this.buildMiamiNightEnvRT(pmrem);
    pmrem.dispose();

    this.audio = new AudioEngine();
    this.input = new InputManager();
    this.chaseCam = new ChaseCamera();

    this.garageScene = new GarageScene();
    this.garageScene.setEnvironment(this.envRT.texture);
    this.garageCleanup = this.garageScene.attachPointerControls(this.canvas);
    this.loadRealHDRIs();
    this.preloadOSMMap();

    this.hud = new HUD(this.uiRoot, this.input, {
      onCycleCamera: () => {
        this.audio.playUIClick();
        this.chaseCam.cycleMode();
      },
      onTogglePause: () => {
        this.audio.playUIClick();
        this.togglePause();
      },
      onResetCar: () => {
        this.audio.playUIClick();
        this.resetPlayerToTrack();
      },
      onToggleMute: () => {
        this.isMuted = !this.isMuted;
        const cur = this.saveManager.getSettings().masterVolume;
        this.saveManager.updateSettings({
          masterVolume: this.isMuted ? 0 : cur > 0 ? cur : 0.75
        });
      },
      onOpenSettings: () => {
        this.audio.playUIClick();
        this.menuUI.showSettingsModal(true);
      },
      onRestartRace: () => {
        this.audio.playUIClick();
        this.startMode(this.activeMode);
      },
      onExitToMenu: () => {
        this.audio.playUIClick();
        this.returnToMenu();
      },
      onOpenGarage: () => {
        this.audio.playUIClick();
        this.openGarageFromAnywhere();
      }
    });

    this.menuUI = new MenuAndGarageUI(this.uiRoot, this.saveManager, {
      onStartMode: (mode) => {
        this.audio.unlock();
        this.audio.playUIClick();
        this.startMode(mode);
      },
      onSelectOrBuyCar: (carId) => {
        this.audio.unlock();
        const owned = this.saveManager.isCarOwned(carId);
        const ok = owned
          ? this.saveManager.selectCar(carId)
          : this.saveManager.buyCar(carId);
        if (ok) {
          if (!owned) this.audio.playCashRegister();
          else this.audio.playUIClick();
          this.refreshGarageCar();
        }
        this.menuUI.refresh();
      },
      onUpgradePart: (carId, part: keyof CarUpgrades) => {
        this.audio.unlock();
        const res = this.saveManager.purchaseUpgrade(carId, part);
        if (res.ok) {
          this.audio.playCashRegister();
          this.menuUI.refresh();
        }
      },
      onVisualChange: (carId, patch) => {
        this.saveManager.updateVisuals(carId, patch);
        if (this.garageCarRig) {
          this.garageCarRig.applyVisuals(
            this.saveManager.getVisuals(carId),
            this.saveManager.getTuning(carId)
          );
        }
      },
      onTuningChange: (carId, patch) => {
        this.saveManager.updateTuning(carId, patch);
        if (this.garageCarRig) {
          this.garageCarRig.applyVisuals(
            this.saveManager.getVisuals(carId),
            this.saveManager.getTuning(carId)
          );
        }
      },
      onResetTuning: (carId) => {
        this.audio.playUIClick();
        this.saveManager.resetTuning(carId);
        if (this.garageCarRig) {
          this.garageCarRig.applyVisuals(
            this.saveManager.getVisuals(carId),
            this.saveManager.getTuning(carId)
          );
        }
        this.menuUI.refresh();
      },
      onImportGlb: (carId, dataUrl) => {
        this.saveManager.updateVisuals(carId, { customGlbDataUrl: dataUrl });
        this.refreshGarageCar();
        this.menuUI.refresh();
      },
      onSettingsChange: (patch) => {
        const updated = this.saveManager.updateSettings(patch);
        this.applySettingsLive(updated);
      },
      onGarageFocus: (focus: GarageFocus) => {
        this.garageScene.setFocus(focus);
      },
      onPlayClick: () => {
        this.audio.unlock();
        this.audio.playUIClick();
        if (this.phase === 'menu') {
          this.phase = 'garage';
        }
      }
    });

    this.actionCleanup = this.input.onAction((act) => {
      if (act === 'camera' && (this.phase === 'racing' || this.phase === 'countdown')) {
        this.chaseCam.cycleMode();
      } else if (act === 'pause' && (this.phase === 'racing' || this.phase === 'paused')) {
        this.togglePause();
      } else if (act === 'reset' && this.phase === 'racing') {
        this.resetPlayerToTrack();
      }
    });

    window.addEventListener('resize', this.handleResize);
    this.handleResize();

    this.menuUI.showMainMenu();
    this.refreshGarageCar();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private applyQualityToRenderer(quality: QualityLevel): void {
    const maxDpr = quality === 'low' ? 1.0 : quality === 'medium' ? 1.5 : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = quality !== 'low';
    if (quality !== 'low') {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    if (this.dirLight) {
      const sz = quality === 'high' ? 2048 : 1024;
      if (this.dirLight.shadow.mapSize.x !== sz) {
        this.dirLight.shadow.mapSize.set(sz, sz);
        this.dirLight.shadow.map?.dispose();
        this.dirLight.shadow.map = null;
      }
    }
  }

  private applySettingsLive(settings: GameSettings): void {
    this.applyQualityToRenderer(settings.quality);
    this.handleResize();

    if (this.playerPhysics) {
      const carId = this.saveManager.getSelectedCarId();
      this.playerPhysics.applyConfig(
        getCarSpec(carId),
        this.saveManager.getUpgrades(carId),
        this.saveManager.getTuning(carId),
        settings
      );
    }

    if (
      this.raceScene &&
      this.track &&
      this.textures &&
      this.cityQuality !== settings.quality
    ) {
      this.rebuildCity(settings.quality);
      this.rebuildTraffic(settings.quality);
    }
  }

  private ensureComposer(scene: THREE.Scene, camera: THREE.Camera): void {
    const quality = this.saveManager.getSettings().quality;
    if (quality === 'low') {
      if (this.composer) {
        this.composer.dispose();
        this.bloomPass?.dispose();
        this.outputPass?.dispose();
        this.composer = null;
        this.bloomPass = null;
        this.outputPass = null;
      }
      return;
    }

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;

    if (
      !this.composer ||
      this.composerScene !== scene ||
      this.composerCamera !== camera
    ) {
      try {
        this.composer?.dispose();
        this.bloomPass?.dispose();
        this.outputPass?.dispose();
        this.composer = new EffectComposer(this.renderer);
        this.renderPass = new RenderPass(scene, camera);
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(w, h),
          quality === 'high' ? 0.26 : 0.18,
          0.34,
          1.12
        );
        this.outputPass = new OutputPass();
        this.composer.addPass(this.renderPass);
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(this.outputPass);
        this.composerScene = scene;
        this.composerCamera = camera;
      } catch {
        this.composer = null;
      }
    } else if (this.bloomPass) {
      this.bloomPass.strength = quality === 'high' ? 0.26 : 0.18;
    }
  }

  private renderScene(scene: THREE.Scene, camera: THREE.Camera): void {
    const quality = this.saveManager.getSettings().quality;
    if (quality === 'low') {
      this.renderer.render(scene, camera);
      return;
    }
    this.ensureComposer(scene, camera);
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
  }

  /**
   * Builds a physically balanced coastal Miami Night IBL environment map:
   * deep midnight teal sky + controlled warm sodium, neon cyan & Miami magenta
   * horizon light bands (no 80+ HDR sun/floodlight spikes that blow wet asphalt
   * and building walls out to pure white).
   */
  private buildMiamiNightEnvRT(
    pmrem: THREE.PMREMGenerator
  ): THREE.WebGLRenderTarget {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#071018');

    const domeGeo = new THREE.SphereGeometry(24, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 ground = vec3(0.06, 0.09, 0.12);
          vec3 horizon = vec3(0.09, 0.17, 0.22);
          vec3 zenith = vec3(0.02, 0.05, 0.08);
          vec3 col = y >= 0.0
            ? mix(horizon, zenith, smoothstep(0.0, 0.65, y))
            : mix(horizon, ground, smoothstep(0.0, -0.35, y));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // Controlled Miami skyline & neon reflection ribbons around the horizon
    const stripGeo = new THREE.PlaneGeometry(1, 1);
    const strips: {
      pos: [number, number, number];
      scale: [number, number];
      color: string;
    }[] = [
      // Overhead soft cool moonlight canopy strip (gives crisp hood reflections)
      { pos: [0, 14, 0], scale: [14, 14], color: '#2b4a62' },
      // Warm sodium downtown glow strips (west & north-west)
      { pos: [-16, 3.5, -8], scale: [14, 2.8], color: '#b87638' },
      { pos: [-14, 2.8, 10], scale: [12, 2.4], color: '#a86832' },
      // Electric NFS Heat cyan & magenta accent strips (gives wet puddles & car paint color!)
      { pos: [16, 3.2, -9], scale: [12, 2.4], color: '#1ca8c8' },
      { pos: [15, 2.6, 11], scale: [10, 2.2], color: '#b82e78' },
      { pos: [0, 3.0, -17], scale: [16, 2.6], color: '#247aa0' },
      { pos: [0, 2.8, 17], scale: [14, 2.4], color: '#8f4870' }
    ];

    const stripMats: THREE.Material[] = [];
    for (const s of strips) {
      const m = new THREE.MeshBasicMaterial({
        color: s.color,
        side: THREE.DoubleSide
      });
      stripMats.push(m);
      const mesh = new THREE.Mesh(stripGeo, m);
      mesh.position.set(s.pos[0], s.pos[1], s.pos[2]);
      mesh.lookAt(0, 0, 0);
      mesh.scale.set(s.scale[0], s.scale[1], 1);
      envScene.add(mesh);
    }

    const rt = pmrem.fromScene(envScene, 0.04);
    domeGeo.dispose();
    domeMat.dispose();
    stripGeo.dispose();
    stripMats.forEach((m) => m.dispose());
    return rt;
  }

  private loadRealHDRIs(): void {
    const rgbe = new RGBELoader();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    rgbe.load(
      './assets/hdri/golden_bay_1k.hdr',
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        this.garageEnvRT = pmrem.fromEquirectangular(tex);
        tex.dispose();
        this.garageScene.setEnvironment(this.garageEnvRT.texture);
        pmrem.dispose();
      },
      undefined,
      () => {
        pmrem.dispose();
      }
    );
  }

  private preloadOSMMap(): Promise<OSMMapData | null> {
    if (!this.osmPromise) {
      this.osmPromise = fetch('./assets/map/miami_osm.json')
        .then((res) => (res.ok ? (res.json() as Promise<OSMMapData>) : null))
        .then((data) => {
          this.osmData = data;
          return data;
        })
        .catch(() => null);
    }
    return this.osmPromise;
  }

  private ensureTextures(): RealCityTextures {
    if (!this.textures) {
      const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      this.textures = createRealCityTextures(maxAniso);
    }
    return this.textures;
  }

  private async loadCarRig(
    carId: string,
    isPlayer: boolean,
    overrideVisuals?: ReturnType<SaveManager['getVisuals']>,
    overrideTuning?: ReturnType<SaveManager['getTuning']>
  ): Promise<CarRig> {
    const spec = getCarSpec(carId);
    const visuals = overrideVisuals ?? this.saveManager.getVisuals(carId);
    const tuning = overrideTuning ?? this.saveManager.getTuning(carId);
    const textures = this.ensureTextures();
    const glbSource = visuals.customGlbDataUrl || spec.glbPath;

    if (glbSource) {
      try {
        return await loadCustomGLBCar(
          glbSource,
          spec,
          visuals,
          tuning,
          isPlayer,
          textures.carbonTexture
        );
      } catch {
        // Graceful fallback to procedural chassis if GLB fails
      }
    }
    return buildProceduralCar(spec, visuals, tuning, isPlayer, textures.carbonTexture);
  }

  private async refreshGarageCar(): Promise<void> {
    const token = ++this.garageLoadToken;
    const carId = this.saveManager.getSelectedCarId();
    const rig = await this.loadCarRig(carId, true);

    if (token !== this.garageLoadToken) {
      rig.dispose();
      return;
    }

    if (this.garageCarRig) {
      this.garageCarRig.dispose();
    }
    this.garageCarRig = rig;
    this.garageScene.setCarRig(rig);
  }

  private async ensureRaceWorld(): Promise<void> {
    this.ensureTextures();
    if (!this.osmData) {
      await this.preloadOSMMap();
    }
    if (!this.track) {
      this.track = new Track();
      this.minimapPoints = this.track.getMinimapPoints();
      this.checkpointPoints = this.track
        .getCheckpoints()
        .map((c) => ({ x: c.point.x, z: c.point.z }));
    }
    if (!this.raceScene) {
      this.raceScene = new THREE.Scene();
      // Keep background null so the custom GLSL NFS Heat Teal-Slate Coastal Night Sky Dome renders cleanly
      this.raceScene.background = null;
      this.raceScene.environment = this.cityEnvRT
        ? this.cityEnvRT.texture
        : this.envRT.texture;
      this.raceScene.fog = new THREE.FogExp2('#071116', 0.00105);

      const aspect =
        (this.canvas.clientWidth || window.innerWidth) /
        Math.max(1, this.canvas.clientHeight || window.innerHeight);
      this.raceCamera = new THREE.PerspectiveCamera(62, aspect, 0.25, 1600);

      const hemi = new THREE.HemisphereLight('#26485e', '#101822', 0.62);
      this.raceScene.add(hemi);

      const dir = new THREE.DirectionalLight('#5a7ba2', 0.44);
      dir.position.set(140, 220, 120);
      dir.castShadow = true;
      dir.shadow.camera.near = 20;
      dir.shadow.camera.far = 550;
      const d = 160;
      dir.shadow.camera.left = -d;
      dir.shadow.camera.right = d;
      dir.shadow.camera.top = d;
      dir.shadow.camera.bottom = -d;
      const q = this.saveManager.getSettings().quality;
      const sSize = q === 'high' ? 2048 : 1024;
      dir.shadow.mapSize.set(sSize, sSize);
      this.raceScene.add(dir);
      this.raceScene.add(dir.target);
      this.dirLight = dir;

      // 2 Leapfrogging Dynamic Streetlamp PointLights (zero mobile GPU bloat, sweeps real highlights across car paint!)
      this.warmLampLight = new THREE.PointLight('#ffba68', 13, 34, 1.75);
      this.coolLampLight = new THREE.PointLight('#6ce8ff', 8, 30, 1.75);
      this.raceScene.add(this.warmLampLight, this.coolLampLight);

      this.effects = new EffectsManager(this.raceScene, this.ensureTextures());
      this.rebuildCity(q);
      this.traffic = new TrafficManager(this.raceScene, this.track, q);
    } else if (this.cityQuality !== this.saveManager.getSettings().quality) {
      const nextQ = this.saveManager.getSettings().quality;
      this.rebuildCity(nextQ);
      this.rebuildTraffic(nextQ);
    }
  }

  private rebuildCity(quality: QualityLevel): void {
    if (!this.raceScene || !this.track || !this.textures) return;
    if (this.cityGroup) {
      this.raceScene.remove(this.cityGroup);
      this.cityHandle?.dispose();
      this.cityHandle = null;
      this.cityGroup = null;
    }
    const builder = new OSMCityBuilder();
    this.cityGroup = builder.build(
      this.track,
      this.textures,
      quality,
      this.osmData
    );
    this.cityHandle =
      (this.cityGroup.userData.cityHandle as CityUpdateHandle | undefined) ?? null;
    this.raceScene.add(this.cityGroup);
    this.cityQuality = quality;
  }

  private rebuildTraffic(quality: QualityLevel): void {
    if (!this.raceScene || !this.track) return;
    this.traffic?.dispose();
    this.traffic = new TrafficManager(this.raceScene, this.track, quality);
  }

  private updateLeapfrogStreetlamps(px: number, pz: number): void {
    if (!this.cityHandle || !this.warmLampLight || !this.coolLampLight) return;
    const lamps = this.cityHandle.getLampPositions();
    if (lamps.length === 0) return;

    // Assign warmLampLight strictly to nearest even-index lamp & coolLampLight to nearest odd-index lamp
    // so light colors never swap abruptly at midpoint crossings!
    let evenIdx = -1;
    let evenD2 = Infinity;
    let oddIdx = -1;
    let oddD2 = Infinity;

    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      const dx = l.x - px;
      const dz = l.z - pz;
      const d2 = dx * dx + dz * dz;
      if ((i & 1) === 0) {
        if (d2 < evenD2) {
          evenD2 = d2;
          evenIdx = i;
        }
      } else if (d2 < oddD2) {
        oddD2 = d2;
        oddIdx = i;
      }
    }

    if (evenIdx >= 0) {
      const l1 = lamps[evenIdx];
      this.warmLampLight.position.set(l1.x, l1.y - 0.3, l1.z);
    }
    if (oddIdx >= 0) {
      const l2 = lamps[oddIdx];
      this.coolLampLight.position.set(l2.x, l2.y - 0.3, l2.z);
    }
  }

  private clearRaceCars(): void {
    if (!this.raceScene) return;
    if (this.playerRig) {
      this.raceScene.remove(this.playerRig.root);
      this.playerRig.dispose();
      this.playerRig = null;
    }
    for (const rig of this.aiRigs) {
      this.raceScene.remove(rig.root);
      rig.dispose();
    }
    this.aiRigs = [];
    this.aiRacers = [];
  }

  private async startMode(mode: GameMode): Promise<void> {
    this.activeMode = mode;
    await this.ensureRaceWorld();
    if (!this.raceScene || !this.raceCamera || !this.track || !this.textures) return;

    this.clearRaceCars();
    this.effects?.clear();
    this.menuUI.hideAll();
    this.hud.hideFinish();

    const carId = this.saveManager.getSelectedCarId();
    const spec = getCarSpec(carId);
    const upgrades = this.saveManager.getUpgrades(carId);
    const visuals = this.saveManager.getVisuals(carId);
    const tuning = this.saveManager.getTuning(carId);
    const settings = this.saveManager.getSettings();

    this.playerPhysics = new VehiclePhysics(spec, upgrades, tuning, settings);
    this.audio.setEngineProfile(spec.engineType);

    this.playerRig = await this.loadCarRig(carId, true, visuals, tuning);
    this.raceScene.add(this.playerRig.root);

    const gridCount = mode === 'race' ? 6 : 1;
    const grid = this.track.getStartGrid(gridCount);
    const playerSlot = mode === 'race' ? grid[grid.length - 1] : grid[0];

    this.playerPhysics.reset(
      playerSlot.x,
      playerSlot.y,
      playerSlot.z,
      playerSlot.yaw
    );
    const initialState = this.playerPhysics.getState();
    this.playerRig.updateFromState(initialState, 0);
    this.chaseCam.reset(initialState, this.raceCamera);

    this.playerLapProgressS = playerSlot.s;
    this.playerTotalProgress = playerSlot.s - this.track.getTotalLength();
    this.currentLap = 1;
    this.hasPassedLapMidpoint = false;
    this.raceElapsedMs = 0;
    this.lapStartMs = 0;
    this.bestSessionLapMs = null;
    this.driftTimeLeftSec = DRIFT_DURATION_SEC;
    this.speedTrapBannerText = null;
    this.speedTrapBannerTimer = 0;
    this.speedTrapCooldowns.clear();

    // Spawn 5 AI racers in Street Race mode
    if (mode === 'race') {
      const pool = CAR_ROSTER.filter((c) => c.id !== spec.id);
      for (let i = 0; i < 5; i++) {
        const aiSpec = pool[i % pool.length];
        const aiVis = createDefaultVisuals(aiSpec);
        aiVis.primaryColor = AI_COLORS[i % AI_COLORS.length];
        aiVis.underglowColor = AI_COLORS[i % AI_COLORS.length];
        const skill = 0.85 + i * 0.035;
        const ai = new AIRacer(
          `ai_${i}`,
          AI_NAMES[i % AI_NAMES.length],
          aiSpec,
          aiVis,
          skill
        );
        const slot = grid[i];
        ai.reset(slot.x, slot.y, slot.z, slot.yaw, slot.s);
        ai.totalProgress = slot.s - this.track.getTotalLength();

        const aiRig = await this.loadCarRig(
          aiSpec.id,
          false,
          aiVis,
          {
            finalDriveOffset: 0,
            stiffnessOffset: 0,
            rideHeightOffset: 0,
            camberFront: -1.5,
            camberRear: -1.2,
            brakeBalance: 0.56,
            driftBias: 0
          }
        );
        aiRig.updateFromState(ai.physics.getState(), 0);
        this.raceScene.add(aiRig.root);
        this.aiRacers.push(ai);
        this.aiRigs.push(aiRig);
      }
    }

    this.hud.show(mode, settings);
    this.hud.showPause(false);

    if (mode === 'free_roam') {
      this.phase = 'racing';
      this.countdownTimer = 0;
    } else {
      this.phase = 'countdown';
      this.countdownTimer = 3.2;
      this.lastCountdownBeep = 4;
    }
  }

  private resetPlayerToTrack(): void {
    if (!this.playerPhysics || !this.track) return;
    const st = this.playerPhysics.getState();
    const sample = this.track.sampleAt(st.x, st.z);
    const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    this.playerPhysics.reset(
      sample.point.x,
      sample.point.y,
      sample.point.z,
      yaw
    );
  }

  private togglePause(): void {
    if (this.phase === 'racing') {
      this.phase = 'paused';
      this.hud.showPause(true);
      this.audio.stopDrivingLoops();
    } else if (this.phase === 'paused') {
      this.phase = 'racing';
      this.hud.showPause(false);
    }
  }

  private returnToMenu(): void {
    this.audio.stopDrivingLoops();
    this.hud.hide();
    this.phase = 'menu';
    this.menuUI.showMainMenu();
    this.refreshGarageCar();
  }

  private openGarageFromAnywhere(): void {
    this.audio.stopDrivingLoops();
    this.hud.hide();
    this.phase = 'garage';
    this.menuUI.showGarage();
    this.refreshGarageCar();
  }

  private updateRaceProgress(dt: number, state: VehicleState): void {
    if (!this.track) return;
    const totalLen = this.track.getTotalLength();
    const sample = this.track.sampleAt(state.x, state.z);
    const prevS = this.playerLapProgressS;
    const curS = sample.s;

    if (curS > totalLen * 0.35 && curS < totalLen * 0.65) {
      this.hasPassedLapMidpoint = true;
    }

    // Detect forward wrap across s = 0
    if (prevS > totalLen * 0.78 && curS < totalLen * 0.22) {
      if (this.hasPassedLapMidpoint) {
        this.hasPassedLapMidpoint = false;
        const lapTime = this.raceElapsedMs - this.lapStartMs;
        if (this.bestSessionLapMs === null || lapTime < this.bestSessionLapMs) {
          this.bestSessionLapMs = lapTime;
        }
        this.lapStartMs = this.raceElapsedMs;
        this.currentLap += 1;

        if (this.activeMode === 'race' && this.currentLap > RACE_LAPS) {
          this.finishSession();
          return;
        }
        if (this.activeMode === 'time_attack') {
          this.saveManager.recordRaceResult({
            lapMs: lapTime,
            rewardCredits: 3500
          });
        }
      }
    }

    this.playerLapProgressS = curS;
    this.playerTotalProgress = (this.currentLap - 1) * totalLen + curS;

    // Speed traps in Free Roam
    if (this.activeMode === 'free_roam') {
      if (this.speedTrapBannerTimer > 0) {
        this.speedTrapBannerTimer -= dt;
        if (this.speedTrapBannerTimer <= 0) {
          this.speedTrapBannerText = null;
        }
      }
      for (const [id, cd] of this.speedTrapCooldowns.entries()) {
        if (cd > 0) this.speedTrapCooldowns.set(id, cd - dt);
      }
      const traps: SpeedTrap[] = this.track.getSpeedTraps();
      for (const trap of traps) {
        const dx = state.x - trap.point.x;
        const dz = state.z - trap.point.z;
        const distSq = dx * dx + dz * dz;
        const cd = this.speedTrapCooldowns.get(trap.id) ?? 0;
        if (distSq < 225 && cd <= 0 && state.speedKmh > 90) {
          this.speedTrapCooldowns.set(trap.id, 12);
          const bonus = Math.round(state.speedKmh * 12);
          this.saveManager.addCredits(bonus);
          this.audio.playCashRegister();
          this.speedTrapBannerText = `${trap.name}: ${Math.round(
            state.speedKmh
          )} KM/H (+$${bonus.toLocaleString()})`;
          this.speedTrapBannerTimer = 3.2;
        }
      }
    }

    if (this.activeMode === 'drift') {
      this.driftTimeLeftSec = Math.max(0, this.driftTimeLeftSec - dt);
      if (this.driftTimeLeftSec <= 0) {
        this.finishSession();
      }
    }
  }

  private computePosition(): number {
    let pos = 1;
    for (const ai of this.aiRacers) {
      if (ai.totalProgress > this.playerTotalProgress) {
        pos += 1;
      }
    }
    return pos;
  }

  private finishSession(): void {
    if (!this.playerPhysics) return;
    this.phase = 'finished';
    this.audio.stopDrivingLoops();

    const state = this.playerPhysics.getState();
    const totalDrift = Math.round(state.totalDriftScore + state.currentDriftScore);
    const pos = this.activeMode === 'race' ? this.computePosition() : 1;

    let reward = 2500;
    let medal = 'COMPLETED';
    let won = false;

    if (this.activeMode === 'race') {
      const payouts = [22000, 14000, 9000, 6000, 4000, 2500];
      reward = payouts[Math.min(payouts.length - 1, pos - 1)];
      won = pos === 1;
      medal = pos === 1 ? '1ST PLACE' : pos <= 3 ? 'PODIUM' : `${pos}TH PLACE`;
    } else if (this.activeMode === 'drift') {
      if (totalDrift >= 75000) {
        medal = 'DRIFT KING';
        reward = 25000;
      } else if (totalDrift >= 45000) {
        medal = 'GOLD';
        reward = 16000;
      } else if (totalDrift >= 20000) {
        medal = 'SILVER';
        reward = 10000;
      } else {
        medal = 'BRONZE';
        reward = 5000;
      }
    }

    const prevBestDrift = this.saveManager.getData().bestDriftScore;
    const prevBestLap = this.saveManager.getData().bestLapMs;
    const newBestRecord =
      (this.activeMode === 'drift' && totalDrift > prevBestDrift) ||
      (this.bestSessionLapMs !== null &&
        (prevBestLap === null || this.bestSessionLapMs < prevBestLap));

    this.saveManager.recordRaceResult({
      won,
      lapMs: this.bestSessionLapMs,
      driftScore: totalDrift,
      rewardCredits: reward
    });

    const result: FinishResultData = {
      mode: this.activeMode,
      position: pos,
      totalRacers: this.activeMode === 'race' ? 6 : 1,
      totalTimeMs: this.raceElapsedMs,
      bestLapMs: this.bestSessionLapMs,
      driftScore: totalDrift,
      medal,
      rewardCredits: reward,
      newBestRecord
    };

    this.audio.playCashRegister();
    this.hud.showFinish(result);
  }

  private readonly loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.phase === 'menu' || this.phase === 'garage') {
      this.garageScene.update(dt, true);
      this.renderScene(this.garageScene.scene, this.garageScene.camera);
      return;
    }

    if (!this.raceScene || !this.raceCamera || !this.track || !this.playerPhysics || !this.playerRig) {
      return;
    }

    const settings = this.saveManager.getSettings();
    const trackSampler = (x: number, z: number) => this.track!.sampleAt(x, z);

    let countdownText: string | null = null;

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const sec = Math.ceil(this.countdownTimer);
      if (sec !== this.lastCountdownBeep && sec >= 0 && sec <= 3) {
        this.lastCountdownBeep = sec;
        this.audio.playCountdownBeep(sec === 0);
      }

      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        countdownText = 'GO!';
      } else {
        countdownText = String(Math.max(1, sec));
      }

      // Allow revving engine on grid
      const rawInput = this.input.poll(dt, settings);
      const gridInput: ControlInput = {
        ...rawInput,
        brake: 1,
        handbrake: 1,
        steer: 0,
        nitro: 0
      };
      const st = this.playerPhysics.step(dt, gridInput, trackSampler);
      this.playerRig.updateFromState(st, dt);
      this.chaseCam.update(dt, st, this.raceCamera);
      this.audio.update(st, settings, false);
    } else if (this.phase === 'racing') {
      this.raceElapsedMs += dt * 1000;
      const input = this.input.poll(dt, settings);
      if (input.reset) {
        this.resetPlayerToTrack();
      }

      const prevScrape = this.playerPhysics.getState().wallScrapeIntensity;
      const playerState = this.playerPhysics.step(dt, input, trackSampler);

      if (playerState.wallScrapeIntensity > 0.25 && prevScrape <= 0.25) {
        this.chaseCam.addImpactShake(playerState.wallScrapeIntensity * 0.35);
        this.audio.playWallImpact(playerState.wallScrapeIntensity);
      }

      this.playerRig.updateFromState(playerState, dt);

      // Update AI opponents
      const allPositions: { x: number; z: number; id: string }[] = [
        { x: playerState.x, z: playerState.z, id: 'player' }
      ];
      for (const ai of this.aiRacers) {
        const s = ai.physics.getState();
        allPositions.push({ x: s.x, z: s.z, id: ai.id });
      }

      const aiStates: VehicleState[] = [];
      for (let i = 0; i < this.aiRacers.length; i++) {
        const ai = this.aiRacers[i];
        const aiSt = ai.update(
          dt,
          this.track,
          this.playerTotalProgress,
          allPositions
        );
        this.aiRigs[i].updateFromState(aiSt, dt);
        aiStates.push(aiSt);
      }

      // Simple car-to-car bump resolution
      for (let i = 0; i < this.aiRacers.length; i++) {
        const aiSt = aiStates[i];
        const dx = playerState.x - aiSt.x;
        const dz = playerState.z - aiSt.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01 && dist < 2.2) {
          const push = (2.2 - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          playerState.x += nx * push;
          playerState.z += nz * push;
          aiSt.x -= nx * push;
          aiSt.z -= nz * push;
        }
      }

      this.updateRaceProgress(dt, playerState);

      this.chaseCam.update(dt, playerState, this.raceCamera);
      this.effects?.update(
        dt,
        playerState,
        aiStates,
        this.raceCamera.position,
        settings.quality
      );
      this.audio.update(playerState, settings, false);

      // Keep shadow frustum centered on player
      if (this.dirLight) {
        this.dirLight.position.set(
          playerState.x + 120,
          playerState.y + 190,
          playerState.z + 100
        );
        this.dirLight.target.position.set(
          playerState.x,
          playerState.y,
          playerState.z
        );
      }
    }

    const st = this.playerPhysics.getState();
    this.worldClock += dt;
    this.cityHandle?.update(dt, this.worldClock, st);
    if (this.phase === 'countdown' || this.phase === 'racing') {
      this.traffic?.update(dt, st);
    }
    this.updateLeapfrogStreetlamps(st.x, st.z);

    const activeSpec = getCarSpec(this.saveManager.getSelectedCarId());
    const hudData: RaceHudData = {
      mode: this.activeMode,
      position: this.activeMode === 'race' ? this.computePosition() : 1,
      totalRacers: this.activeMode === 'race' ? 6 : 1,
      lap: Math.min(RACE_LAPS, this.currentLap),
      totalLaps: RACE_LAPS,
      elapsedMs: this.raceElapsedMs,
      bestLapMs: this.bestSessionLapMs ?? this.saveManager.getData().bestLapMs,
      countdownText,
      speedTrapText: this.speedTrapBannerText,
      driftTimeLeftSec: this.driftTimeLeftSec,
      minimapPoints: this.minimapPoints,
      checkpoints: this.checkpointPoints,
      aiPositions: this.aiRacers.map((a) => {
        const s = a.physics.getState();
        return { x: s.x, z: s.z };
      }),
      playerPos: { x: st.x, z: st.z, yaw: st.yaw },
      idleRpm: activeSpec.idleRpm,
      redlineRpm: activeSpec.redlineRpm
    };

    if (this.phase === 'countdown' || this.phase === 'racing') {
      this.hud.update(st, hudData, settings);
    }

    this.renderScene(this.raceScene, this.raceCamera);
  };

  private readonly handleResize = (): void => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const aspect = w / h;

    this.renderer.setSize(w, h, false);
    this.garageScene.camera.aspect = aspect;
    this.garageScene.camera.updateProjectionMatrix();

    if (this.raceCamera) {
      this.raceCamera.aspect = aspect;
      this.raceCamera.updateProjectionMatrix();
    }
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.garageCleanup?.();
    this.actionCleanup?.();
    this.hud.dispose();
    this.menuUI.dispose();
    this.input.dispose();
    this.clearRaceCars();
    this.garageCarRig?.dispose();
    this.garageScene.dispose();
    this.cityHandle?.dispose();
    this.traffic?.dispose();
    this.traffic = null;
    this.effects?.dispose();
    this.textures?.dispose();
    this.garageEnvRT?.dispose();
    this.cityEnvRT?.dispose();
    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
    this.envRT.dispose();
    this.renderer.dispose();
  }
}
