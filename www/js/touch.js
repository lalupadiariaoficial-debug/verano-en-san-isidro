// Controles táctiles para teléfonos y tabletas.
const $ = (id) => document.getElementById(id);

const TOOLS = ['hands', 'wrench', 'axe'];
const WHEEL_MAX = 2.2; // radianes de giro del volante en pantalla (unos 125°)

export class Touch {
  constructor(game) {
    this.g = game;
    const q = new URLSearchParams(location.search);
    this.enabled = q.has('touch') || (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
    if (!this.enabled) return;
    document.body.classList.add('touch');
    game.fallbackLook = true;
    this.root = $('touch');
    this.joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.look = { id: null, x: 0, y: 0 };
    this.mode = '';
    this.build();
    // si aparece una ventana (tienda, mapa, libreta...) los dedos dejan de llegar a la palanca:
    // se sueltan solos para que no se quede "pegada"
    const vis = () => {
      const on = this.active();
      if (!on && (this.joy.id !== null || this.look.id !== null)) this.releaseAll();
      this.root.hidden = !on;
      requestAnimationFrame(vis);
    };
    addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => this.releaseAll());
    vis();
    // pantalla completa y horizontal al empezar
    for (const id of ['btnNew', 'btnContinue', 'btnResume']) {
      $(id).addEventListener('click', () => this.fullscreen());
    }
    $('rotateOk').onclick = () => document.body.classList.add('rotOk');
    // la barra de herramientas se puede tocar
    document.querySelectorAll('#toolbar [data-t]').forEach((e) => e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); this.g.equip(e.dataset.t); }));
  }

  fullscreen() {
    const d = document.documentElement;
    try {
      const p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen?.();
      if (p && p.then) p.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    } catch (e) { /* algunos navegadores no lo permiten */ }
  }

  build() {
    const R = this.root, g = this.g, I = g.input;
    R.innerHTML = `
      <div id="tLook"></div>
      <div id="tJoy"><i></i></div>
      <div id="tWheel"><div class="rim"><b class="sp1"></b><b class="sp2"></b><b class="sp3"></b><i></i></div></div>
      <div class="tTop">
        <button data-a="pause" aria-label="Pausa">❚❚</button>
        <button data-a="notes">Libreta</button>
        <button data-a="map">Mapa</button>
        <button data-a="phone">📱 Teléfono<b id="tPhoneBadge" class="tBadge" hidden></b></button>
        <button data-a="crank" class="crank" hidden>Marcha</button>
        <button data-a="buse" class="buse" hidden>Usar</button>
        <button data-a="horn" class="horn" hidden>Claxon</button>
      </div>
      <div class="tPad" data-m="foot">
        <button data-a="loosen">Aflojar</button>
        <button data-a="drop">Soltar</button>
        <button data-a="jump">Saltar</button>
        <button data-a="crouch" class="tog">Agachar</button>
        <button data-a="run" class="tog">Correr</button>
        <button data-a="tool">Herram.</button>
        <button class="big" data-a="use">Usar</button>
        <button class="big alt" data-a="act">Acción</button>
      </div>
      <div class="tPad" data-m="truck">
        <button data-a="ign">Llave</button>
        <button data-a="choke">Ahog.</button>
        <button data-a="up">Cambio ▲</button>
        <button data-a="down">Cambio ▼</button>
        <button data-a="hb">Freno mano</button>
        <button data-a="lights">Luces</button>
        <button data-a="exit">Bajar</button>
        <button class="big alt" data-a="brk">Frenar</button>
        <button class="big" data-a="gas">Acelerar</button>
      </div>
      <div class="tPad" data-m="bus">
        <button data-a="bign">Llave</button>
        <button data-a="bup">Cambio ▲</button>
        <button data-a="bdown">Cambio ▼</button>
        <button data-a="bhb">Freno mano</button>
        <button data-a="blights">Luces</button>
        <button data-a="bdoors">Puerta</button>
        <button data-a="bac">Clima</button>
        <button data-a="exit">Levantarse</button>
        <button class="big alt" data-a="brk">Frenar</button>
        <button class="big" data-a="gas">Acelerar</button>
      </div>
      <div class="tPad" data-m="moto">
        <button data-a="mlights">Luces</button>
        <button data-a="mengine">Motor</button>
        <button data-a="mrev" class="tog">Reversa</button>
        <button data-a="exit">Bajar</button>
        <button class="big alt" data-a="brk">Frenar</button>
        <button class="big" data-a="gas">Acelerar</button>
      </div>`;
    this.pads = [...R.querySelectorAll('.tPad')];
    this.togs = { crouch: R.querySelector('[data-a="crouch"]'), run: R.querySelector('[data-a="run"]') };
    this.runOn = false; this.crouchOn = false;
    this.crankBtn = R.querySelector('.tTop .crank');
    this.buseBtn = R.querySelector('.tTop .buse');
    this.hornBtn = R.querySelector('.tTop .horn');
    this.gas = false; this.brk = false; this.thr = 0; this.brkV = 0;
    const T = () => g.truck;
    const down = {
      pause: () => g.pause(),
      notes: () => g.toggleScreen('notes'),
      map: () => g.toggleScreen('mapScr'),
      use: () => g.interact(),
      // manejando el autobús: usa el botón al que apuntas (puerta o clima), sin levantarte
      buse: () => {
        const tg = g.target;
        if (tg && tg.kind === 'hit' && (tg.hit.key === 'busdoorbtn' || tg.hit.key === 'busac')) g.busHit(tg.hit);
        else g.toast('Mira hacia el botón de la puerta o del clima (junto al volante) y toca Usar.');
      },
      act: () => { I.lmb = true; g.useLeft(); },
      loosen: () => { I.rmb = true; g.useRight(); },
      drop: () => g.drop(),
      jump: () => { I.jump = true; },
      crouch: () => { this.crouchOn = !this.crouchOn; },
      run: () => { this.runOn = !this.runOn; },
      tool: () => {
        const st = g.state;
        const have = TOOLS.filter((t) => t === 'hands' || st.tools[t]);
        g.equip(have[(have.indexOf(st.equip) + 1) % have.length]);
      },
      crank: () => { I.key = true; },
      horn: () => { I.horn = true; },
      ign: () => { const t = T(); t.ignition = !t.ignition; g.audio.click(); if (!t.ignition && t.eng.running) t.eng.running = false; },
      choke: () => { const t = T(); t.eng.choke = !t.eng.choke; g.audio.click(); },
      up: () => T().shiftUp(),
      down: () => T().shiftDown(),
      hb: () => { const t = T(); t.handbrake = !t.handbrake; g.audio.click(); },
      lights: () => { const t = T(); t.lights = !t.lights; g.audio.click(); },
      exit: () => g.interact(),
      gas: () => { this.gas = true; },
      brk: () => { this.brk = true; },
      phone: () => g.openPhone(),
      bign: () => { const b = g.bus; b.ignition = !b.ignition; g.audio.click(); if (!b.ignition && b.eng.running) b.eng.running = false; },
      bup: () => { g.bus.shiftUp(); g.audio.click(); },
      bdown: () => { g.bus.shiftDown(); g.audio.click(); },
      bhb: () => { g.bus.handbrake = !g.bus.handbrake; g.audio.click(); },
      blights: () => { g.bus.lights = !g.bus.lights; g.audio.click(); },
      bdoors: () => g.busDoors(),
      bac: () => g.busAC(),
      mlights: () => g.motoLights(),
      mengine: () => g.motoEngine(),
      mrev: () => g.motoReverse(),
    };
    const up = {
      act: () => { I.lmb = false; },
      loosen: () => { I.rmb = false; },
      jump: () => { I.jump = false; },
      crank: () => { I.key = false; },
      horn: () => { I.horn = false; },
      gas: () => { this.gas = false; },
      brk: () => { this.brk = false; },
    };
    R.querySelectorAll('button[data-a]').forEach((b) => {
      const a = b.dataset.a;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!this.active() && !['notes', 'map', 'phone'].includes(a)) return;
        b.classList.add('press');
        try { b.setPointerCapture(e.pointerId); } catch (_) {}
        g.audio.init();
        down[a]?.();
      });
      const rel = (e) => { b.classList.remove('press'); up[a]?.(); };
      b.addEventListener('pointerup', rel);
      b.addEventListener('pointercancel', rel);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    // palanca (mitad izquierda) y vista (resto de la pantalla)
    const look = $('tLook'), joyEl = $('tJoy'), knob = joyEl.firstElementChild;
    this.knob = knob; this.joyEl = joyEl;
    look.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.active()) return;
      try { look.setPointerCapture(e.pointerId); } catch (_) {}
      if (this.mode === 'foot' && e.clientX < innerWidth * 0.42) {
        // un dedo nuevo en la mitad izquierda siempre toma la palanca
        Object.assign(this.joy, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
        joyEl.style.left = e.clientX + 'px'; joyEl.style.top = e.clientY + 'px';
        joyEl.classList.add('on');
      } else if (this.look.id === null) {
        Object.assign(this.look, { id: e.pointerId, x: e.clientX, y: e.clientY });
      }
    });
    look.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.joy.id) {
        const J = this.joy, max = 56;
        let dx = e.clientX - J.ox, dy = e.clientY - J.oy;
        const L = Math.hypot(dx, dy);
        if (L > max) { dx *= max / L; dy *= max / L; }
        J.x = dx / max; J.y = dy / max;
        knob.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (e.pointerId === this.look.id) {
        const P = this.g.player, s = 0.0055;
        P.yaw -= (e.clientX - this.look.x) * s;
        P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - (e.clientY - this.look.y) * s));
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    });
    const end = (e) => {
      if (e.pointerId === this.joy.id) { this.joy.id = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; joyEl.classList.remove('on'); }
      if (e.pointerId === this.look.id) this.look.id = null;
    };
    look.addEventListener('pointerup', end);
    look.addEventListener('pointercancel', end);
    look.addEventListener('lostpointercapture', end);
    // volante: se gira arrastrando el dedo alrededor del centro, y regresa solo al soltarlo
    const wEl = $('tWheel'), rim = wEl.firstElementChild;
    this.wheel = { id: null, a0: 0, rot: 0, base: 0, el: wEl, rim };
    const ang = (e) => { const r = wEl.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
    wEl.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!this.active() || this.wheel.id !== null) return;
      try { wEl.setPointerCapture(e.pointerId); } catch (_) {}
      Object.assign(this.wheel, { id: e.pointerId, a0: ang(e), base: this.wheel.rot });
      g.audio.init();
    });
    wEl.addEventListener('pointermove', (e) => {
      const W = this.wheel;
      if (e.pointerId !== W.id) return;
      let d = ang(e) - W.a0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      // acumula vueltas para que no brinque al cruzar ±180°
      W.base += d; W.a0 = ang(e);
      W.rot = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, W.base));
      W.base = W.rot;
    });
    const wEnd = (e) => { if (e.pointerId === this.wheel.id) this.wheel.id = null; };
    wEl.addEventListener('pointerup', wEnd);
    wEl.addEventListener('pointercancel', wEnd);
    wEl.addEventListener('lostpointercapture', wEnd);
  }

  active() { const g = this.g; return g.started && !g.paused && !g.openScreen; }

  releaseAll() {
    if (!this.joy) return;
    this.joy.id = null; this.joy.x = this.joy.y = 0;
    this.look.id = null;
    if (this.knob) this.knob.style.transform = '';
    if (this.joyEl) this.joyEl.classList.remove('on');
    this.gas = this.brk = false;
    if (this.wheel) this.wheel.id = null;
    const I = this.g.input;
    I.fwd = I.back = I.left = I.right = I.lmb = I.rmb = I.key = I.jump = false;
    if (I.steerAxis !== undefined) I.steerAxis = I.thrAxis = I.brakeAxis = 0;
    if (this.root) this.root.querySelectorAll('.press').forEach((b) => b.classList.remove('press'));
  }

  // se llama cada cuadro desde el juego
  update() {
    if (!this.enabled) return;
    const g = this.g, I = g.input;
    if (!this.active()) return;
    const now = performance.now(), dt = Math.min(0.1, (now - (this._t || now)) / 1000); this._t = now;
    const mode = g.riding ? 'moto' : g.driving ? 'truck' : g.busMode === 'drive' ? 'bus' : 'foot';
    if (mode !== this.mode) {
      this.mode = mode;
      for (const p of this.pads) p.hidden = p.dataset.m !== mode;
      if (mode !== 'foot') { this.crouchOn = false; }
      document.body.classList.toggle('tDrive', mode !== 'foot');
      this.gas = this.brk = false; this.thr = this.brkV = 0;
      this.wheel.id = null; this.wheel.rot = 0;
    }
    // marcha pequeña arriba: solo con el motor apagado (camioneta o autobús)
    const eng = mode === 'truck' ? g.truck.eng : mode === 'bus' ? g.bus.eng : null;
    const showCrank = !!eng && !eng.running;
    if (this.crankBtn.hidden === showCrank) {
      this.crankBtn.hidden = !showCrank;
      if (!showCrank) { I.key = false; this.crankBtn.classList.remove('press'); }
    }
    // "Usar" pequeño arriba: solo manejando el autobús; se ilumina al apuntar a un botón
    const showHorn = mode !== 'foot';
    if (this.hornBtn.hidden === showHorn) { this.hornBtn.hidden = !showHorn; if (!showHorn) I.horn = false; }
    const showUse = mode === 'bus';
    if (this.buseBtn.hidden === showUse) this.buseBtn.hidden = !showUse;
    if (showUse) { const tg = g.target, on = !!(tg && tg.kind === 'hit' && (tg.hit.key === 'busdoorbtn' || tg.hit.key === 'busac')); if (this.buseBtn.classList.contains('on') !== on) this.buseBtn.classList.toggle('on', on); }
    const J = this.joy, th = 0.32;
    I.fwd = J.y < -th; I.back = J.y > th; I.left = J.x < -th; I.right = J.x > th;
    // ejes analógicos con zona muerta y curva suave: poquito de palanca = poquito de giro
    const curve = (v, dead) => { const a = Math.max(0, (Math.abs(v) - dead) / (1 - dead)); return Math.sign(v) * Math.pow(Math.min(1, a), 1.4); };
    if (mode === 'foot') { delete I.steerAxis; delete I.thrAxis; delete I.brakeAxis; }
    else {
      I.fwd = I.back = I.left = I.right = false;
      const W = this.wheel;
      if (W.id === null) W.rot *= Math.max(0, 1 - dt * 7); // el volante regresa al centro
      if (Math.abs(W.rot) < 0.002) W.rot = 0;
      W.rim.style.transform = `rotate(${W.rot}rad)`;
      W.el.classList.toggle('on', W.id !== null);
      I.steerAxis = -curve(W.rot / WHEEL_MAX, 0.04);
      // pedales: suben rápido pero no de golpe, para poder dosificar a toquecitos
      this.thr += ((this.gas ? 1 : 0) - this.thr) * Math.min(1, dt * (this.gas ? 4 : 10));
      this.brkV += ((this.brk ? 1 : 0) - this.brkV) * Math.min(1, dt * (this.brk ? 6 : 12));
      I.thrAxis = this.thr < 0.01 ? 0 : this.thr;
      I.brakeAxis = this.brkV < 0.01 ? 0 : this.brkV;
    }
    const mag = Math.hypot(J.x, J.y);
    I.run = mode === 'foot' && !this.crouchOn && (this.runOn || mag > 0.97);
    I.crouch = mode === 'foot' && this.crouchOn;
    this.togs.run.classList.toggle('on', this.runOn);
    this.togs.crouch.classList.toggle('on', this.crouchOn);
    if (this.revBtn || (this.revBtn = this.root.querySelector('[data-a="mrev"]'))) this.revBtn.classList.toggle('on', !!g.moto.reverse);
  }

  // traduce las indicaciones de teclado a los botones en pantalla
  label(t) {
    return t
      .replace(/\[E\/G\]/g, '[Usar]')
      .replace(/\[Mantén clic\]/g, '[Mantén Acción]')
      .replace(/\[Clic der\.\/Rueda ↓\]/g, '[Aflojar]')
      .replace(/\[Clic\/Rueda ↑\]/g, '[Acción]')
      .replace(/\[Clic\]/g, '[Acción]')
      .replace(/\[Espacio\]/g, '[Saltar]')
      .replace(/\[E\]/g, '[Usar]')
      .replace(/\[G\]/g, '[Soltar]')
      .replace(/saca la llave \(2\)/g, 'saca la llave (Herram.)');
  }
}
