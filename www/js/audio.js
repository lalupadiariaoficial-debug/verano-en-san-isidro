// Procedural audio with WebAudio (no files needed)
export class Audio {
  constructor() {
    this.ok = false;
  }
  // al salir de la app / apagar la pantalla: silencio total; al volver, sigue
  setActive(on) {
    if (!this.ok || !this.ctx) return;
    try { if (on) this.ctx.resume?.(); else this.ctx.suspend?.(); } catch (e) {}
  }
  init() {
    if (this.ok) { this.ctx.resume?.(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      this.ctx = new C();
    } catch (e) { return; }
    const ctx = this.ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0.7; this.master.connect(ctx.destination);
    // noise buffer
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // engine
    this.eGain = ctx.createGain(); this.eGain.gain.value = 0;
    this.eFilter = ctx.createBiquadFilter(); this.eFilter.type = 'lowpass'; this.eFilter.frequency.value = 400; this.eFilter.Q.value = 3;
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    this.o1.connect(this.eFilter); this.o2.connect(g2); g2.connect(this.eFilter);
    const ns = ctx.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    this.exNoise = ctx.createGain(); this.exNoise.gain.value = 0.15;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 200; nf.Q.value = 0.7;
    this.nf = nf;
    ns.connect(nf); nf.connect(this.exNoise); this.exNoise.connect(this.eFilter);
    this.eFilter.connect(this.eGain); this.eGain.connect(this.master);
    this.o1.start(); this.o2.start(); ns.start();
    // crank
    this.cGain = ctx.createGain(); this.cGain.gain.value = 0;
    const cs = ctx.createBufferSource(); cs.buffer = this.noise; cs.loop = true;
    const cf = ctx.createBiquadFilter(); cf.type = 'lowpass'; cf.frequency.value = 900;
    // el pulso del motor de arranque va en una etapa aparte, antes del volumen,
    // para que con el volumen en cero no se escuche nada
    this.cLfo = ctx.createOscillator(); this.cLfo.frequency.value = 9;
    const pulse = ctx.createGain(); pulse.gain.value = 0.6;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.4;
    this.cLfo.connect(lfoG); lfoG.connect(pulse.gain);
    cs.connect(cf); cf.connect(pulse); pulse.connect(this.cGain); this.cGain.connect(this.master);
    cs.start(); this.cLfo.start();
    // ambient wind
    const ws = ctx.createBufferSource(); ws.buffer = this.noise; ws.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 600; wf.Q.value = 0.5;
    this.wf = wf;
    this.wGain = ctx.createGain(); this.wGain.gain.value = 0.02;
    this.gust = 0;
    ws.connect(wf); wf.connect(this.wGain); this.wGain.connect(this.master); ws.start();
    this.crickets = 0;
    this.ok = true;
  }
  engine(running, rpm, throttle, loud, missing) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const f = Math.max(20, (rpm / 60) * 2);
    this.o1.frequency.setTargetAtTime(f, t, 0.05);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.eFilter.frequency.setTargetAtTime(250 + rpm * 0.25 + throttle * 600 + (loud ? 500 : 0), t, 0.05);
    this.nf.frequency.setTargetAtTime(100 + rpm * 0.1, t, 0.05);
    this.exNoise.gain.setTargetAtTime(loud ? 0.5 : 0.15 + (missing ? 0.4 : 0), t, 0.1);
    this.eGain.gain.setTargetAtTime(running ? (0.12 + throttle * 0.1) * (loud ? 1.6 : 1) : 0, t, 0.08);
  }
  crank(on) {
    if (!this.ok) return;
    this.cGain.gain.setTargetAtTime(on ? 0.35 : 0, this.ctx.currentTime, 0.03);
  }
  blip(freq, dur = 0.06, type = 'square', vol = 0.15) {
    if (!this.ok) return;
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(ctx.currentTime + dur + 0.02);
  }
  thud(vol = 0.5) {
    if (!this.ok) return;
    const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 300;
    g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(ctx.currentTime + 0.3);
  }
  click() { this.blip(1800, 0.02, 'square', 0.08); }
  ratchet() { this.blip(2400 + Math.random() * 400, 0.025, 'square', 0.06); }
  cash() { this.blip(1200, 0.08, 'triangle', 0.2); setTimeout(() => this.blip(1600, 0.15, 'triangle', 0.2), 90); }
  pour(on) {
    if (!this.ok) return;
    if (on && !this.pourSrc) {
      const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 2; g.gain.value = 0.12;
      s.connect(f); f.connect(g); g.connect(this.master); s.start();
      this.pourSrc = s;
    } else if (!on && this.pourSrc) { this.pourSrc.stop(); this.pourSrc = null; }
  }
  // lluvia: ruido filtrado, el volumen sigue a la intensidad
  rain(level) {
    if (!this.ok) return;
    if (!this.rGain) {
      const ctx = this.ctx, s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
      s.buffer = this.noise; s.loop = true; hp.type = 'highpass'; hp.frequency.value = 900; lp.type = 'lowpass'; lp.frequency.value = 6000;
      this.rGain = ctx.createGain(); this.rGain.gain.value = 0;
      s.connect(hp); hp.connect(lp); lp.connect(this.rGain); this.rGain.connect(this.master); s.start();
    }
    this.rGain.gain.setTargetAtTime(level * 0.22, this.ctx.currentTime, 0.5);
  }
  thunder(vol = 0.7) {
    if (!this.ok) return;
    const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(70, t + 2.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 3);
  }
  // animales: mugido, rebuzno, cacareo
  animal(kind, vol = 0.25) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (kind === 'chicken') { for (let i = 0; i < 4; i++) setTimeout(() => this.blip(700 + Math.random() * 500, 0.05, 'square', vol * 0.25), i * 90); return; }
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = kind === 'cow' ? 500 : 1200;
    const dur = kind === 'cow' ? 1.4 : 1.1;
    if (kind === 'cow') { o.frequency.setValueAtTime(120, t); o.frequency.linearRampToValueAtTime(150, t + 0.5); o.frequency.linearRampToValueAtTime(105, t + dur); }
    else { for (let i = 0; i < 4; i++) { o.frequency.setValueAtTime(i % 2 ? 260 : 520, t + i * 0.27); } }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  horn(on) {
    if (!this.ok) return;
    if (on && !this.hornO) {
      const ctx = this.ctx, a = ctx.createOscillator(), b = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      a.type = b.type = 'square'; a.frequency.value = 410; b.frequency.value = 520; f.type = 'lowpass'; f.frequency.value = 1800; g.gain.value = 0.12;
      a.connect(f); b.connect(f); f.connect(g); g.connect(this.master); a.start(); b.start();
      this.hornO = [a, b];
    } else if (!on && this.hornO) { this.hornO.forEach((o) => o.stop()); this.hornO = null; }
  }
  ambient(dt, night, indoor) {
    if (!this.ok) return;
    // viento suave con ráfagas lentas
    this.gust += dt;
    const g = 0.5 + 0.5 * Math.sin(this.gust * 0.31) * Math.sin(this.gust * 0.17 + 1.3);
    this.wGain.gain.setTargetAtTime(indoor ? 0.006 : 0.008 + 0.022 * g, this.ctx.currentTime, 0.8);
    this.wf.frequency.setTargetAtTime(450 + 400 * g, this.ctx.currentTime, 0.8);
    this.crickets -= dt;
    if (this.crickets <= 0) {
      if (night) { for (let i = 0; i < 3; i++) setTimeout(() => this.blip(4200 + Math.random() * 300, 0.04, 'sine', 0.015), i * 70); this.crickets = 0.4 + Math.random() * 0.8; }
      else { const f0 = 2500 + Math.random() * 1500; for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) setTimeout(() => this.blip(f0 + Math.random() * 800, 0.07, 'sine', 0.02), i * 110); this.crickets = 2 + Math.random() * 6; }
    }
  }
}
