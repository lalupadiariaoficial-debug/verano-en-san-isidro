// Controles táctiles para teléfonos y tabletas.
const $ = (id) => document.getElementById(id);

const TOOLS = ['hands', 'wrench', 'axe'];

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
      <div class="tTop">
        <button data-a="pause" aria-label="Pausa">❚❚</button>
        <button data-a="notes">Libreta</button>
        <button data-a="map">Mapa</button>
        <button data-a="phone">Llamadas</button>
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
        <button class="big" data-a="crank">Marcha</button>
      </div>
      <div class="tPad" data-m="bus">
        <button data-a="bign">Llave</button>
        <button data-a="bup">Cambio ▲</button>
        <button data-a="bdown">Cambio ▼</button>
        <button data-a="bhb">Freno mano</button>
        <button data-a="blights">Luces</button>
        <button data-a="bdoors">Puertas</button>
        <button data-a="bac">Clima</button>
        <button data-a="exit">Levantarse</button>
        <button class="big" data-a="crank">Marcha</button>
      </div>
      <div class="tPad" data-m="moto">
        <button data-a="mlights">Luces</button>
        <button data-a="mengine">Motor</button>
        <button data-a="exit">Bajar</button>
        <button class="big alt" data-a="mbrake">Frenar</button>
      </div>`;
    this.pads = [...R.querySelectorAll('.tPad')];
    this.togs = { crouch: R.querySelector('[data-a="crouch"]'), run: R.querySelector('[data-a="run"]') };
    this.runOn = false; this.crouchOn = false;
    const T = () => g.truck;
    const down = {
      pause: () => g.pause(),
      notes: () => g.toggleScreen('notes'),
      map: () => g.toggleScreen('mapScr'),
      use: () => g.interact(),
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
      ign: () => { const t = T(); t.ignition = !t.ignition; g.audio.click(); if (!t.ignition && t.eng.running) t.eng.running = false; },
      choke: () => { const t = T(); t.eng.choke = !t.eng.choke; g.audio.click(); },
      up: () => T().shiftUp(),
      down: () => T().shiftDown(),
      hb: () => { const t = T(); t.handbrake = !t.handbrake; g.audio.click(); },
      lights: () => { const t = T(); t.lights = !t.lights; g.audio.click(); },
      exit: () => g.interact(),
      mbrake: () => { I.jump = true; },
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
    };
    const up = {
      act: () => { I.lmb = false; },
      loosen: () => { I.rmb = false; },
      jump: () => { I.jump = false; },
      crank: () => { I.key = false; },
      mbrake: () => { I.jump = false; },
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
      if (e.clientX < innerWidth * 0.42) {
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
  }

  active() { const g = this.g; return g.started && !g.paused && !g.openScreen; }

  releaseAll() {
    if (!this.joy) return;
    this.joy.id = null; this.joy.x = this.joy.y = 0;
    this.look.id = null;
    if (this.knob) this.knob.style.transform = '';
    if (this.joyEl) this.joyEl.classList.remove('on');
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
    const mode = g.riding ? 'moto' : g.driving ? 'truck' : g.busMode === 'drive' ? 'bus' : 'foot';
    if (mode !== this.mode) {
      this.mode = mode;
      for (const p of this.pads) p.hidden = p.dataset.m !== mode;
      if (mode !== 'foot') { this.crouchOn = false; }
    }
    const J = this.joy, th = 0.32;
    I.fwd = J.y < -th; I.back = J.y > th; I.left = J.x < -th; I.right = J.x > th;
    // ejes analógicos con zona muerta y curva suave: poquito de palanca = poquito de giro
    const curve = (v, dead) => { const a = Math.max(0, (Math.abs(v) - dead) / (1 - dead)); return Math.sign(v) * Math.pow(Math.min(1, a), 1.4); };
    if (mode === 'foot') { delete I.steerAxis; delete I.thrAxis; delete I.brakeAxis; }
    else {
      I.steerAxis = -curve(J.x, 0.12);
      I.thrAxis = Math.max(0, -curve(J.y, 0.15));
      I.brakeAxis = Math.max(0, curve(J.y, 0.15));
    }
    const mag = Math.hypot(J.x, J.y);
    I.run = mode === 'foot' && !this.crouchOn && (this.runOn || mag > 0.97);
    I.crouch = mode === 'foot' && this.crouchOn;
    this.togs.run.classList.toggle('on', this.runOn);
    this.togs.crouch.classList.toggle('on', this.crouchOn);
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
