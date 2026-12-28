import { EngineType, GameSettings, VehicleState } from '../types/game';

interface EngineProfileConfig {
  cylinders: number;
  baseWave: OscillatorType;
  harmWave: OscillatorType;
  harmRatio: number;
  subGain: number;
  filterBaseHz: number;
  filterMaxHz: number;
  hasTurbo: boolean;
  hasSupercharger: boolean;
  driveAmount: number;
}

const ENGINE_PROFILES: Record<EngineType, EngineProfileConfig> = {
  I4_TURBO: {
    cylinders: 4,
    baseWave: 'sawtooth',
    harmWave: 'triangle',
    harmRatio: 2.0,
    subGain: 0.35,
    filterBaseHz: 260,
    filterMaxHz: 2400,
    hasTurbo: true,
    hasSupercharger: false,
    driveAmount: 22
  },
  I6_TT: {
    cylinders: 6,
    baseWave: 'sawtooth',
    harmWave: 'sawtooth',
    harmRatio: 1.5,
    subGain: 0.4,
    filterBaseHz: 300,
    filterMaxHz: 2800,
    hasTurbo: true,
    hasSupercharger: false,
    driveAmount: 28
  },
  V8_SC: {
    cylinders: 8,
    baseWave: 'sawtooth',
    harmWave: 'square',
    harmRatio: 0.5,
    subGain: 0.65,
    filterBaseHz: 210,
    filterMaxHz: 2100,
    hasTurbo: false,
    hasSupercharger: true,
    driveAmount: 36
  },
  V8_TT: {
    cylinders: 8,
    baseWave: 'sawtooth',
    harmWave: 'triangle',
    harmRatio: 1.5,
    subGain: 0.52,
    filterBaseHz: 250,
    filterMaxHz: 2600,
    hasTurbo: true,
    hasSupercharger: false,
    driveAmount: 32
  },
  V10_NA: {
    cylinders: 10,
    baseWave: 'sawtooth',
    harmWave: 'sawtooth',
    harmRatio: 2.0,
    subGain: 0.32,
    filterBaseHz: 380,
    filterMaxHz: 3800,
    hasTurbo: false,
    hasSupercharger: false,
    driveAmount: 26
  },
  V12_TT: {
    cylinders: 12,
    baseWave: 'sawtooth',
    harmWave: 'triangle',
    harmRatio: 2.5,
    subGain: 0.38,
    filterBaseHz: 360,
    filterMaxHz: 4200,
    hasTurbo: true,
    hasSupercharger: false,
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

  // Turbo / Supercharger
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private scOsc: OscillatorNode | null = null;
  private scGain: GainNode | null = null;

  // Shared noise buffer & continuous loops (tire screech + NOS jet)
  private noiseBuffer: AudioBuffer | null = null;
  private screechSource: AudioBufferSourceNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private nosSource: AudioBufferSourceNode | null = null;
  private nosFilter: BiquadFilterNode | null = null;
  private nosGain: GainNode | null = null;

  private currentProfile: EngineProfileConfig = ENGINE_PROFILES.I4_TURBO;
  private initialized = false;
  private prevThrottle = 0;
  private prevTurboPsi = 0;
  private lastBackfireMs = 0;
  private lastBovMs = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    if (!this.oscPrimary || !this.oscHarmonic || !this.engineShaper || !this.subGainNode) return;
    this.oscPrimary.type = this.currentProfile.baseWave;
    this.oscHarmonic.type = this.currentProfile.harmWave;
    this.subGainNode.gain.value = this.currentProfile.subGain;
    this.engineShaper.curve = makeDistortionCurve(this.currentProfile.driveAmount);
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  setEngineProfile(engineType: EngineType): void {
    this.currentProfile = ENGINE_PROFILES[engineType] ?? ENGINE_PROFILES.I4_TURBO;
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

    // Engine fundamental firing frequency
    const firingHz = Math.max(
      24,
      (state.rpm / 60) * (this.currentProfile.cylinders * 0.5) * 0.55
    );
    this.oscPrimary?.frequency.setTargetAtTime(firingHz, now, 0.025);
    this.oscHarmonic?.frequency.setTargetAtTime(firingHz * this.currentProfile.harmRatio, now, 0.025);
    this.oscSub?.frequency.setTargetAtTime(firingHz * 0.5, now, 0.025);

    const load = Math.max(0, Math.min(1, state.throttle * 0.8 + (state.rpm / 9000) * 0.25));
    const cutoff =
      this.currentProfile.filterBaseHz +
      (this.currentProfile.filterMaxHz - this.currentProfile.filterBaseHz) * load;
    this.engineFilter?.frequency.setTargetAtTime(cutoff, now, 0.03);
    this.engineOutGain?.gain.setTargetAtTime(0.18 + load * 0.22, now, 0.03);

    // Turbo spool + Blow-off valve flutter
    if (this.currentProfile.hasTurbo && state.turboPsi > 0.2) {
      const psiNorm = Math.min(1, state.turboPsi / 22);
      this.turboOsc?.frequency.setTargetAtTime(1600 + psiNorm * 3400, now, 0.04);
      this.turboGain?.gain.setTargetAtTime(psiNorm * 0.055, now, 0.04);
    } else {
      this.turboGain?.gain.setTargetAtTime(0, now, 0.05);
    }

    const nowMs = performance.now();
    if (
      this.currentProfile.hasTurbo &&
      this.prevThrottle > 0.55 &&
      state.throttle < 0.2 &&
      this.prevTurboPsi > 4.5 &&
      nowMs - this.lastBovMs > 420
    ) {
      this.lastBovMs = nowMs;
      this.triggerBlowOffValve(ctx, now);
    }

    // Supercharger whine
    if (this.currentProfile.hasSupercharger) {
      const scHz = 650 + (state.rpm / 7500) * 2900;
      this.scOsc?.frequency.setTargetAtTime(scHz, now, 0.03);
      this.scGain?.gain.setTargetAtTime(0.015 + state.throttle * 0.045, now, 0.04);
    } else {
      this.scGain?.gain.setTargetAtTime(0, now, 0.05);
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
  }

  private triggerBlowOffValve(ctx: AudioContext, now: number): void {
    if (!this.noiseBuffer || !this.sfxBusGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.24);
    filter.Q.value = 5.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.09);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBusGain);
    src.start(now);
    src.stop(now + 0.28);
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
    this.turboGain?.gain.setTargetAtTime(0, now, 0.04);
    this.scGain?.gain.setTargetAtTime(0, now, 0.04);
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
