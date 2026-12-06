// Busca versiones nuevas del APK en GitHub Releases (sólo dentro de la app de Android).
const $ = (id) => document.getElementById(id);

function info() {
  const A = window.AndroidApp;
  if (!A) return null;
  try { return { A, cur: Number(A.versionCode()), name: String(A.versionName()), repo: String(A.repo()) }; }
  catch (e) { return { error: 'La app no pudo leer su versión (' + e.message + ').' }; }
}

export async function checkUpdate(manual = false, boxId = 'updBox') {
  const box = $(boxId);
  const v = info();
  if (!v) { if (manual) alert('Las actualizaciones automáticas sólo funcionan en la app de Android.'); return; }
  box.hidden = false;
  if (v.error) { box.innerHTML = `<small>${v.error}</small>`; return; }
  box.innerHTML = `<small>Versión ${v.name} · buscando actualizaciones...</small>`;
  try {
    const r = await fetch(`https://api.github.com/repos/${v.repo}/releases/latest?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) { box.innerHTML = `<small>Versión ${v.name} · no se pudo revisar GitHub (error ${r.status}).</small> <button id="btnRetry">Reintentar</button>`; box.querySelector('#btnRetry').onclick = () => checkUpdate(true, boxId); return; }
    const rel = await r.json();
    const code = Number(String(rel.tag_name || '').replace(/\D/g, ''));
    const apk = (rel.assets || []).find((a) => a.name.endsWith('.apk'));
    if (!apk || !(code > v.cur)) { box.innerHTML = `<small>Versión ${v.name} · tienes la más reciente.</small>`; return; }
    box.innerHTML = `<b>Hay una versión nueva (${rel.name || rel.tag_name}).</b> <button id="btnUpd" class="primary">Actualizar</button> <button id="btnBrowser">Con el navegador</button> <small>Tu partida guardada se conserva.</small>`;
    box.querySelector('#btnBrowser').onclick = () => openBrowser(v.A, apk.browser_download_url);
    box.querySelector('#btnUpd').onclick = () => {
      box.innerHTML = '<b>Descargando la actualización... <span class="pct"></span></b> <small>Cuando termine, Android te pedirá instalarla.</small>';
      window.onUpdProgress = (p) => { const e = box.querySelector('.pct'); if (e) e.textContent = p >= 0 ? p + '%' : ''; };
      window.onUpdStage = (m) => { box.innerHTML = `<b>${m}</b>`; };
      window.onUpdError = (m) => {
        box.innerHTML = `<small>No se pudo actualizar: ${m}.</small> <button id="btnRetry">Reintentar</button> <button id="btnBrowser" class="primary">Descargar con el navegador</button>`;
        box.querySelector('#btnRetry').onclick = () => checkUpdate(true, boxId);
        box.querySelector('#btnBrowser').onclick = () => openBrowser(v.A, apk.browser_download_url);
      };
      try { v.A.downloadUpdate(apk.browser_download_url); }
      catch (e) { window.onUpdError(e.message); }
    };
  } catch (e) {
    box.innerHTML = `<small>Versión ${v.name} · sin conexión para buscar actualizaciones.</small> <button id="btnRetry">Reintentar</button>`;
    box.querySelector('#btnRetry').onclick = () => checkUpdate(true, boxId);
  }
}

// Plan B: el navegador descarga el APK y Android lo instala desde la notificación de descarga.
function openBrowser(A, url) {
  try { A.openUrl(url); } catch (e) { location.href = url; }
}
