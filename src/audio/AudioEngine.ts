import { EngineType, GameSettings, VehicleState } from '../types/game';

interface EngineProfileConfig {
  cylinders: number;
  orderScale: number;
  baseWave: OscillatorType;
  harmWave: OscillatorType;
  harmRatio: number;
  harmGain: number;
  subRatio: number;
  subGain: number;
  filterBaseHz: number;
  filterMaxHz: number;
  filterQ: number;
  hasTurbo: boolean;
  turboGainScale: number;
  turboPitchBase: number;
  turboPitchSpan: number;
  bovStyle: 'none' | 'flutter' | 'wastegate' | 'crisp';
  hasSupercharger: boolean;
  hasHybridInverter: boolean;
  hasPdkBurp: boolean;
  itbBarkGain: number;
  driveAmount: number;
}

const ENGINE_PROFILES: Record<EngineType, EngineProfileConfig> = {
  // Miata BP-ZE / E30 M3 S14: crisp 2nd-order NA rasp + ITB intake bark, zero turbo
  I4_NA: {
    cylinders: 4,
    orderScale: 0.56,
    baseWave: 'sawtooth',
    harmWave: 'sawtooth',
    harmRatio: 2.0,
    harmGain: 0.52,
    subRatio: 0.5,
    subGain: 0.24,
    filterBaseHz: 320,
    filterMaxHz: 3100,
    filterQ: 3.1,
    hasTurbo: false,
    turboGainScale: 0,
    turboPitchBase: 1800,
    turboPitchSpan: 2400,
    bovStyle: 'none',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: false,
    itbBarkGain: 0.12,
    driveAmount: 24
  },
  // Silvia S15 SR20DET: T28 turbo spool + prominent 'stututu' compressor flutter
  I4_TURBO: {
    cylinders: 4,
    orderScale: 0.55,
    baseWave: 'sawtooth',
    harmWave: 'triangle',
    harmRatio: 2.0,
    harmGain: 0.44,
    subRatio: 0.5,
    subGain: 0.36,
    filterBaseHz: 260,
    filterMaxHz: 2500,
    filterQ: 2.4,
    hasTurbo: true,
    turboGainScale: 0.068,
    turboPitchBase: 1900,
    turboPitchSpan: 3600,
    bovStyle: 'flutter',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: false,
    itbBarkGain: 0,
    driveAmount: 25
  },
  // Skyline R34 RB26DETT: silky 3rd-order 8,000 RPM inline-6 scream + twin-turbo spool
  I6_TT: {
    cylinders: 6,
    orderScale: 0.58,
    baseWave: 'sawtooth',
    harmWave: 'sawtooth',
    harmRatio: 1.5,
    harmGain: 0.55,
    subRatio: 0.5,
    subGain: 0.34,
    filterBaseHz: 310,
    filterMaxHz: 3400,
    filterQ: 2.6,
    hasTurbo: true,
    turboGainScale: 0.06,
    turboPitchBase: 1750,
    turboPitchSpan: 3500,
    bovStyle: 'flutter',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: false,
    itbBarkGain: 0.03,
    driveAmount: 28
  },
  // Porsche 930: deep air-cooled boxer pulse + dramatic K27 turbo surge & wastegate bark
  FLAT6_TURBO: {
    cylinders: 6,
    orderScale: 0.5,
    baseWave: 'sawtooth',
    harmWave: 'square',
    harmRatio: 1.333,
    harmGain: 0.42,
    subRatio: 0.5,
    subGain: 0.56,
    filterBaseHz: 220,
    filterMaxHz: 2450,
    filterQ: 2.5,
    hasTurbo: true,
    turboGainScale: 0.072,
    turboPitchBase: 1450,
    turboPitchSpan: 3800,
    bovStyle: 'wastegate',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: false,
    itbBarkGain: 0,
    driveAmount: 34
  },
  // Porsche 992: tight modern boxer growl + snappy PDK shift burp
  FLAT6_TT: {
    cylinders: 6,
    orderScale: 0.54,
    baseWave: 'sawtooth',
    harmWave: 'triangle',
    harmRatio: 1.5,
    harmGain: 0.48,
    subRatio: 0.5,
    subGain: 0.46,
    filterBaseHz: 270,
    filterMaxHz: 3000,
    filterQ: 2.3,
    hasTurbo: true,
    turboGainScale: 0.045,
    turboPitchBase: 1850,
    turboPitchSpan: 3000,
    bovStyle: 'crisp',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: true,
    itbBarkGain: 0,
    driveAmount: 28
  },
  // Ferrari 458 Italia: razor-sharp flat-plane crank 9,000 RPM shriek
  V8_FPC_NA: {
    cylinders: 8,
    orderScale: 0.62,
    baseWave: 'sawtooth',
    harmWave: 'sawtooth',
    harmRatio: 2.0,
    harmGain: 0.64,
    subRatio: 0.5,
    subGain: 0.22,
    filterBaseHz: 420,
    filterMaxHz: 4600,
    filterQ: 3.4,
    hasTurbo: false,
    turboGainScale: 0,
    turboPitchBase: 1800,
    turboPitchSpan: 2400,
    bovStyle: 'none',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: true,
    itbBarkGain: 0.08,
    driveAmount: 30
  },
  // Supercharged cross-plane V8 rumble + loud blower whine
  V8_SC: {
    cylinders: 8,
    orderScale: 0.52,
    baseWave: 'sawtooth',
    harmWave: 'square',
    harmRatio: 0.5,
    harmGain: 0.5,
    subRatio: 0.5,
    subGain: 0.65,
    filterBaseHz: 210,
    filterMaxHz: 2150,
    filterQ: 2.1,
    hasTurbo: false,
    turboGainScale: 0,
    turboPitchBase: 1600,
    turboPitchSpan: 2400,
    bovStyle: 'none',
    hasSupercharger: true,
    hasHybridInverter: false,
    hasPdkBurp: false,
    itbBarkGain: 0,
    driveAmount: 36
  },
  // Twin-turbo V8 growl
  V8_TT: {
    cylinders: 8,
    orderScale: 0.54,
    baseWave: 'sawtooth',
    harmWave: 'triangle',
    harmRatio: 1.5,
    harmGain: 0.46,
    subRatio: 0.5,
    subGain: 0.52,
    filterBaseHz: 250,
    filterMaxHz: 2700,
    filterQ: 2.2,
    hasTurbo: true,
    turboGainScale: 0.052,
    turboPitchBase: 1700,
    turboPitchSpan: 3200,
    bovStyle: 'crisp',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: true,
    itbBarkGain: 0,
    driveAmount: 32
  },
  // McLaren P1: twin-turbo V8 roar + high-pitched electric motor inverter whine
  V8_TT_HYBRID: {
    cylinders: 8,
    orderScale: 0.57,
    baseWave: 'sawtooth',
    harmWave: 'sawtooth',
    harmRatio: 1.5,
    harmGain: 0.5,
    subRatio: 0.5,
    subGain: 0.45,
    filterBaseHz: 290,
    filterMaxHz: 3300,
    filterQ: 2.5,
    hasTurbo: true,
    turboGainScale: 0.056,
    turboPitchBase: 2000,
    turboPitchSpan: 3600,
    bovStyle: 'wastegate',
    hasSupercharger: false,
    hasHybridInverter: true,
    hasPdkBurp: true,
    itbBarkGain: 0,
    driveAmount: 32
  },
  // Naturally aspirated V10 wail
  V10_NA: {
    cylinders: 10,
    orderScale: 0.58,
    baseWave: 'sawtooth',
    harmWave: 'sawtooth',
    harmRatio: 2.0,
    harmGain: 0.56,
    subRatio: 0.5,
    subGain: 0.3,
    filterBaseHz: 380,
    filterMaxHz: 4000,
    filterQ: 2.9,
    hasTurbo: false,
    turboGainScale: 0,
    turboPitchBase: 1800,
    turboPitchSpan: 2400,
    bovStyle: 'none',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: true,
    itbBarkGain: 0.06,
    driveAmount: 27
  },
  // Lamborghini Centenario: rich 6th-order 8,600 RPM V12 orchestral howl
  V12_NA: {
    cylinders: 12,
    orderScale: 0.6,
    baseWave: 'sawtooth',
    harmWave: 'sawtooth',
    harmRatio: 2.0,
    harmGain: 0.62,
    subRatio: 0.5,
    subGain: 0.32,
    filterBaseHz: 410,
    filterMaxHz: 4800,
    filterQ: 3.2,
    hasTurbo: false,
    turboGainScale: 0,
    turboPitchBase: 1800,
    turboPitchSpan: 2400,
    bovStyle: 'none',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: true,
    itbBarkGain: 0.07,
    driveAmount: 29
  },
  // Twin-turbo V12 exotic scream
  V12_TT: {
    cylinders: 12,
    orderScale: 0.57,
    baseWave: 'sawtooth',
    harmWave: 'triangle',
    harmRatio: 2.5,
    harmGain: 0.5,
    subRatio: 0.5,
    subGain: 0.38,
    filterBaseHz: 360,
    filterMaxHz: 4200,
    filterQ: 2.6,
    hasTurbo: true,
    turboGainScale: 0.05,
    turboPitchBase: 1850,
    turboPitchSpan: 3400,
    bovStyle: 'crisp',
    hasSupercharger: false,
    hasHybridInverter: false,
    hasPdkBurp: true,
    itbBarkGain: 0,
    driveAmount: 30
  }
};

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineBusGain: GainNode | null = null;
  private sfxBusGain: GainNode | null = null;

  // Continuous engine & induction nodes
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private subGainNode: GainNode | null = null;
  private harmGainNode: GainNode | null = null;
  private engineShaper: WaveShaperNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineOutGain: GainNode | null = null;

  // ITB intake bark resonance (noise-fed bandpass for high-rev NA engines)
  private itbSource: AudioBufferSourceNode | null = null;
  private itbFilter: BiquadFilterNode | null = null;
  private itbGain: GainNode | null = null;

  // Turbo / Supercharger / Hybrid Inverter
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private scOsc: OscillatorNode | null = null;
  private scGain: GainNode | null = null;
  private evOsc: OscillatorNode | null = null;
  private evOscHarm: OscillatorNode | null = null;
  private evGain: GainNode | null = null;

  // Shared noise buffer & continuous loops (tire screech + NOS jet)
  private noiseBuffer: AudioBuffer | null = null;
  private screechSource: AudioBufferSourceNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private nosSource: AudioBufferSourceNode | null = null;
  private nosFilter: BiquadFilterNode | null = null;
  private nosGain: GainNode | null = null;

  private currentProfile: EngineProfileConfig = ENGINE_PROFILES.I4_NA;
  private initialized = false;
  private prevThrottle = 0;
  private prevTurboPsi = 0;
  private prevGear = 1;
  private lastBackfireMs = 0;
  private lastBovMs = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (!this.initialized && this.ctx) {
      this.setupGraph(this.ctx);
      this.initialized = true;
    }
    return this.ctx;
  }

  private setupGraph(ctx: AudioContext): void {
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.8;
    this.masterGain.connect(ctx.destination);

    this.engineBusGain = ctx.createGain();
    this.engineBusGain.gain.value = 0.75;
    this.engineBusGain.connect(this.masterGain);

    this.sfxBusGain = ctx.createGain();
    this.sfxBusGain.gain.value = 0.8;
    this.sfxBusGain.connect(this.masterGain);

    // Build 2-second white noise buffer
    const bufferSize = ctx.sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Engine chain
    this.oscPrimary = ctx.createOscillator();
    this.oscHarmonic = ctx.createOscillator();
    this.oscSub = ctx.createOscillator();

    this.harmGainNode = ctx.createGain();
    this.harmGainNode.gain.value = 0.45;
    this.subGainNode = ctx.createGain();
    this.subGainNode.gain.value = 0.35;

    this.engineShaper = ctx.createWaveShaper();
    this.engineShaper.oversample = '2x';

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 400;
    this.engineFilter.Q.value = 2.2;

    this.engineOutGain = ctx.createGain();
    this.engineOutGain.gain.value = 0;

    this.oscPrimary.connect(this.engineShaper);
    this.oscHarmonic.connect(this.harmGainNode);
    this.harmGainNode.connect(this.engineShaper);
    this.oscSub.connect(this.subGainNode);
    this.subGainNode.connect(this.engineShaper);

    this.engineShaper.connect(this.engineFilter);
    this.engineFilter.connect(this.engineOutGain);
    this.engineOutGain.connect(this.engineBusGain);

    this.oscSub.type = 'sine';
    this.oscPrimary.start();
    this.oscHarmonic.start();
    this.oscSub.start();

    // ITB induction bark channel (for NA engines like Miata BP-ZE, E30 S14, 458, Centenario)
    this.itbSource = ctx.createBufferSource();
    this.itbSource.buffer = this.noiseBuffer;
    this.itbSource.loop = true;
    this.itbFilter = ctx.createBiquadFilter();
    this.itbFilter.type = 'bandpass';
    this.itbFilter.frequency.value = 950;
    this.itbFilter.Q.value = 3.2;
    this.itbGain = ctx.createGain();
    this.itbGain.gain.value = 0;
    this.itbSource.connect(this.itbFilter);
    this.itbFilter.connect(this.itbGain);
    this.itbGain.connect(this.engineBusGain);
    this.itbSource.start();

    // Turbo spool oscillator
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1800;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.engineBusGain);
    this.turboOsc.start();

    // Supercharger whine oscillator
    this.scOsc = ctx.createOscillator();
    this.scOsc.type = 'triangle';
    this.scOsc.frequency.value = 900;
    this.scGain = ctx.createGain();
    this.scGain.gain.value = 0;
    this.scOsc.connect(this.scGain);
    this.scGain.connect(this.engineBusGain);
    this.scOsc.start();

    // Hybrid electric motor inverter whine (McLaren P1 IPAS)
    this.evOsc = ctx.createOscillator();
    this.evOsc.type = 'sine';
    this.evOsc.frequency.value = 1200;
    this.evOscHarm = ctx.createOscillator();
    this.evOscHarm.type = 'triangle';
    this.evOscHarm.frequency.value = 2400;
    this.evGain = ctx.createGain();
    this.evGain.gain.value = 0;
    const evHarmTrim = ctx.createGain();
    evHarmTrim.gain.value = 0.35;
    this.evOsc.connect(this.evGain);
    this.evOscHarm.connect(evHarmTrim);
    evHarmTrim.connect(this.evGain);
    this.evGain.connect(this.engineBusGain);
    this.evOsc.start();
    this.evOscHarm.start();

    // Tire screech loop
    this.screechSource = ctx.createBufferSource();
    this.screechSource.buffer = this.noiseBuffer;
    this.screechSource.loop = true;
    this.screechFilter = ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1350;
    this.screechFilter.Q.value = 6.5;
    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;
    this.screechSource.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.sfxBusGain);
    this.screechSource.start();

    // NOS jet loop
    this.nosSource = ctx.createBufferSource();
    this.nosSource.buffer = this.noiseBuffer;
    this.nosSource.loop = true;
    this.nosFilter = ctx.createBiquadFilter();
    this.nosFilter.type = 'bandpass';
    this.nosFilter.frequency.value = 650;
    this.nosFilter.Q.value = 1.4;
    this.nosGain = ctx.createGain();
    this.nosGain.gain.value = 0;
    this.nosSource.connect(this.nosFilter);
    this.nosFilter.connect(this.nosGain);
    this.nosGain.connect(this.sfxBusGain);
    this.nosSource.start();

    this.applyProfileToNodes();
  }

  private applyProfileToNodes(): void {
    if (
      !this.oscPrimary ||
      !this.oscHarmonic ||
      !this.engineShaper ||
      !this.subGainNode ||
      !this.harmGainNode ||
      !this.engineFilter
    ) {
      return;
    }
    this.oscPrimary.type = this.currentProfile.baseWave;
    this.oscHarmonic.type = this.currentProfile.harmWave;
    this.harmGainNode.gain.value = this.currentProfile.harmGain;
    this.subGainNode.gain.value = this.currentProfile.subGain;
    this.engineFilter.Q.value = this.currentProfile.filterQ;
    this.engineShaper.curve = makeDistortionCurve(this.currentProfile.driveAmount);
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  setEngineProfile(engineType: EngineType): void {
    this.currentProfile = ENGINE_PROFILES[engineType] ?? ENGINE_PROFILES.I4_NA;
    this.applyProfileToNodes();
  }

  update(state: VehicleState, settings: GameSettings, paused: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.initialized || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const masterVol = Math.max(0, Math.min(1, settings.masterVolume));
    const engineVol = Math.max(0, Math.min(1, settings.engineVolume));
    const sfxVol = Math.max(0, Math.min(1, settings.sfxVolume));

    this.masterGain?.gain.setTargetAtTime(masterVol, now, 0.04);
    this.engineBusGain?.gain.setTargetAtTime(engineVol, now, 0.04);
    this.sfxBusGain?.gain.setTargetAtTime(sfxVol, now, 0.04);

    if (paused) {
      this.stopDrivingLoops();
      return;
    }

    const p = this.currentProfile;

    // Engine fundamental firing frequency
    const firingHz = Math.max(24, (state.rpm / 60) * (p.cylinders * 0.5) * p.orderScale);
    this.oscPrimary?.frequency.setTargetAtTime(firingHz, now, 0.024);
    this.oscHarmonic?.frequency.setTargetAtTime(firingHz * p.harmRatio, now, 0.024);
    this.oscSub?.frequency.setTargetAtTime(firingHz * p.subRatio, now, 0.024);

    const rpmNorm = Math.max(0, Math.min(1, state.rpm / 9000));
    const load = Math.max(0, Math.min(1, state.throttle * 0.78 + rpmNorm * 0.28));
    const cutoff = p.filterBaseHz + (p.filterMaxHz - p.filterBaseHz) * load;
    this.engineFilter?.frequency.setTargetAtTime(cutoff, now, 0.028);
    this.engineOutGain?.gain.setTargetAtTime(0.18 + load * 0.22, now, 0.028);

    // ITB intake bark for naturally aspirated engines (Miata, E30 M3, 458, Centenario)
    if (p.itbBarkGain > 0 && state.throttle > 0.15) {
      const itbHz = 520 + rpmNorm * 1950;
      this.itbFilter?.frequency.setTargetAtTime(itbHz, now, 0.03);
      this.itbGain?.gain.setTargetAtTime(
        p.itbBarkGain * state.throttle * (0.35 + rpmNorm * 0.65),
        now,
        0.03
      );
    } else {
      this.itbGain?.gain.setTargetAtTime(0, now, 0.04);
    }

    // Turbo spool + Blow-off valve / compressor flutter / wastegate bark
    if (p.hasTurbo && state.turboPsi > 0.25) {
      const psiNorm = Math.min(1, state.turboPsi / 22);
      this.turboOsc?.frequency.setTargetAtTime(
        p.turboPitchBase + psiNorm * p.turboPitchSpan,
        now,
        0.04
      );
      this.turboGain?.gain.setTargetAtTime(psiNorm * p.turboGainScale, now, 0.04);
    } else {
      this.turboGain?.gain.setTargetAtTime(0, now, 0.05);
    }

    const nowMs = performance.now();
    if (
      p.hasTurbo &&
      p.bovStyle !== 'none' &&
      this.prevThrottle > 0.5 &&
      state.throttle < 0.22 &&
      this.prevTurboPsi > 4.0 &&
      nowMs - this.lastBovMs > 380
    ) {
      this.lastBovMs = nowMs;
      this.triggerBlowOffValve(ctx, now, p.bovStyle);
    }

    // Supercharger whine
    if (p.hasSupercharger) {
      const scHz = 650 + (state.rpm / 7500) * 2900;
      this.scOsc?.frequency.setTargetAtTime(scHz, now, 0.03);
      this.scGain?.gain.setTargetAtTime(0.015 + state.throttle * 0.045, now, 0.04);
    } else {
      this.scGain?.gain.setTargetAtTime(0, now, 0.05);
    }

    // Hybrid electric motor inverter whine (McLaren P1)
    if (p.hasHybridInverter) {
      const speedNorm = Math.min(1, state.speedKmh / 340);
      const evHz = 950 + rpmNorm * 2800 + speedNorm * 1450;
      const evLevel =
        state.throttle > 0.08
          ? 0.016 + state.throttle * 0.042 + speedNorm * 0.014
          : state.brake > 0.15 && state.speedKmh > 15
            ? 0.022 * state.brake // regenerative braking whine
            : 0.004;
      this.evOsc?.frequency.setTargetAtTime(evHz, now, 0.03);
      this.evOscHarm?.frequency.setTargetAtTime(evHz * 2.0, now, 0.03);
      this.evGain?.gain.setTargetAtTime(evLevel, now, 0.04);
    } else {
      this.evGain?.gain.setTargetAtTime(0, now, 0.05);
    }

    // Snappy PDK / DCT upshift burp (Porsche 992, Ferrari 458, McLaren P1, Centenario)
    if (p.hasPdkBurp && state.gear > this.prevGear && state.throttle > 0.45 && state.rpm > 3500) {
      this.triggerPdkShiftBurp(ctx, now);
    }

    // Exhaust backfire crackle
    if (state.backfireTimer > 0 && nowMs - this.lastBackfireMs > 85) {
      this.lastBackfireMs = nowMs;
      this.triggerBackfirePop(ctx, now);
    }

    // NOS jet whoosh
    if (state.nitroActive) {
      this.nosFilter?.frequency.setTargetAtTime(520 + (state.speedKmh / 320) * 900, now, 0.04);
      this.nosGain?.gain.setTargetAtTime(0.24, now, 0.04);
    } else {
      this.nosGain?.gain.setTargetAtTime(0, now, 0.08);
    }

    // Tire screech on wheel slip
    let maxSkid = 0;
    for (let i = 0; i < state.wheels.length; i++) {
      if (state.wheels[i].skidIntensity > maxSkid) {
        maxSkid = state.wheels[i].skidIntensity;
      }
    }
    const driftBonus = state.isDrifting ? 0.35 : 0;
    const screechLevel = Math.min(1, Math.max(maxSkid, driftBonus));
    if (screechLevel > 0.08 && state.speedKmh > 12) {
      this.screechFilter?.frequency.setTargetAtTime(1150 + screechLevel * 550, now, 0.04);
      this.screechGain?.gain.setTargetAtTime(screechLevel * 0.16, now, 0.04);
    } else {
      this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
    }

    this.prevThrottle = state.throttle;
    this.prevTurboPsi = state.turboPsi;
    this.prevGear = state.gear;
  }

  private triggerBlowOffValve(
    ctx: AudioContext,
    now: number,
    style: 'flutter' | 'wastegate' | 'crisp'
  ): void {
    if (!this.noiseBuffer || !this.sfxBusGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);

    let duration = 0.28;
    if (style === 'flutter') {
      // Classic JDM SR20DET / RB26 'stututu' compressor surge flutter
      filter.frequency.setValueAtTime(3200, now);
      filter.frequency.exponentialRampToValueAtTime(1250, now + 0.34);
      filter.Q.value = 6.2;

      gain.gain.linearRampToValueAtTime(0.16, now + 0.018);
      gain.gain.linearRampToValueAtTime(0.025, now + 0.06);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.095);
      gain.gain.linearRampToValueAtTime(0.022, now + 0.14);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.175);
      gain.gain.linearRampToValueAtTime(0.02, now + 0.22);
      gain.gain.linearRampToValueAtTime(0.07, now + 0.255);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      duration = 0.36;
    } else if (style === 'wastegate') {
      // Aggressive Porsche 930 K27 / P1 external wastegate bark
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(780, now + 0.28);
      filter.Q.value = 3.2;

      gain.gain.linearRampToValueAtTime(0.2, now + 0.015);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
      duration = 0.31;
    } else {
      // Crisp modern recirculating BOV chirp (992 / V8_TT)
      filter.frequency.setValueAtTime(2900, now);
      filter.frequency.exponentialRampToValueAtTime(1600, now + 0.16);
      filter.Q.value = 4.8;

      gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      duration = 0.19;
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBusGain);
    src.start(now);
    src.stop(now + duration);
  }

  private triggerPdkShiftBurp(ctx: AudioContext, now: number): void {
    if (!this.noiseBuffer || !this.sfxBusGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(135, now + 0.07);
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBusGain);
    src.start(now);
    src.stop(now + 0.08);
  }

  private triggerBackfirePop(ctx: AudioContext, now: number): void {
    if (!this.noiseBuffer || !this.sfxBusGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950 + Math.random() * 500, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBusGain);
    src.start(now);
    src.stop(now + 0.08);
  }

  stopDrivingLoops(): void {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;
    this.engineOutGain?.gain.setTargetAtTime(0, now, 0.04);
    this.itbGain?.gain.setTargetAtTime(0, now, 0.04);
    this.turboGain?.gain.setTargetAtTime(0, now, 0.04);
    this.scGain?.gain.setTargetAtTime(0, now, 0.04);
    this.evGain?.gain.setTargetAtTime(0, now, 0.04);
    this.nosGain?.gain.setTargetAtTime(0, now, 0.04);
    this.screechGain?.gain.setTargetAtTime(0, now, 0.04);
  }

  playUIClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBusGain) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.045);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.sfxBusGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playCashRegister(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBusGain) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const freqs = [1180, 1760];
    freqs.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxBusGain!);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  playCountdownBeep(go: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBusGain) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = go ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(go ? 880 : 440, now);

    const dur = go ? 0.36 : 0.16;
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(this.sfxBusGain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  playWallImpact(intensity: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBusGain || !this.noiseBuffer) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const clamped = Math.max(0.05, Math.min(1, intensity));
    const now = ctx.currentTime;

    // Low thud
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    oscGain.gain.setValueAtTime(clamped * 0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(oscGain);
    oscGain.connect(this.sfxBusGain);
    osc.start(now);
    osc.stop(now + 0.21);

    // Metallic crunch noise
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 950;
    filter.Q.value = 1.1;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(clamped * 0.35, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxBusGain);
    src.start(now);
    src.stop(now + 0.24);
  }
}
