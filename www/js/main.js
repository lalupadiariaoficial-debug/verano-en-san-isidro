import { Game } from './game.js';
import { checkUpdate } from './update.js';

const $ = (id) => document.getElementById(id);
const bar = $('loadBar'), lt = $('loadText');

async function boot() {
  const game = new Game();
  window.__game = game;
  game.loop();
  lt.textContent = 'Generando el valle...';
  await game.init((p) => { bar.style.width = Math.round(p * 100) + '%'; });
  bar.style.width = '100%';
  lt.textContent = '';
  $('loading').hidden = true;
  $('menuBtns').hidden = false;
  $('btnContinue').disabled = !game.hasSave();
  checkUpdate();
  // continuar solo después de recuperar los gráficos
  let auto = false;
  try { auto = sessionStorage.getItem('verano_autocontinue') === '1'; sessionStorage.removeItem('verano_autocontinue'); } catch (e) { /* nada */ }
  if (auto && game.hasSave()) { game.start(true); game.toast('Se recuperaron los gráficos. Tu partida continúa donde estabas.'); }
  if (window.AndroidApp) { $('btnUpdPause').hidden = false; $('btnUpdPause').onclick = () => { game.save(); checkUpdate(true, 'updBoxPause'); }; }
  $('btnNew').onclick = () => game.start(false);
  $('btnContinue').onclick = () => game.start(true);
  $('btnResume').onclick = () => { game.resume(); game.lock(); };
  $('btnSave').onclick = () => game.save();
  $('btnTow').onclick = () => { game.resume(); game.towMenu(); };
  $('btnUnstick').onclick = () => { game.unstick(); game.resume(); game.lock(); };
  $('btnQuality').onclick = () => { game.setQuality(game.quality === 'alto' ? 'bajo' : 'alto'); $('btnQuality').textContent = 'Gráficos: ' + game.quality; };
  $('btnHelp').onclick = () => { $('pause').hidden = true; game.notesTab = 'controls'; game.toggleScreen('notes'); game.paused = false; };
  $('btnNotesClose').onclick = () => game.closeScreens();
  $('btnMapClose').onclick = () => game.closeScreens();
}

boot().catch((e) => {
  console.error(e);
  lt.textContent = 'Error al cargar: ' + e.message;
});
