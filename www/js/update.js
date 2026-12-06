// Busca versiones nuevas del APK en GitHub Releases (sólo dentro de la app de Android).
export async function checkUpdate() {
  const A = window.AndroidApp;
  if (!A) return;
  const box = document.getElementById('updBox');
  const cur = Number(A.versionCode());
  const repo = A.repo();
  box.hidden = false;
  box.innerHTML = `<small>Versión ${A.versionName()}</small>`;
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return;
    const rel = await r.json();
    const code = Number(String(rel.tag_name || '').replace(/\D/g, ''));
    const apk = (rel.assets || []).find((a) => a.name.endsWith('.apk'));
    if (!apk || !(code > cur)) { box.innerHTML += ' <small>· al día</small>'; return; }
    box.innerHTML = `<b>Hay una versión nueva (${rel.name || rel.tag_name}).</b> <button id="btnUpd" class="primary">Actualizar</button> <small>Tu partida guardada se conserva.</small>`;
    document.getElementById('btnUpd').onclick = () => {
      A.downloadUpdate(apk.browser_download_url);
      box.innerHTML = '<b>Descargando la actualización...</b> <small>Cuando termine, Android te pedirá instalarla.</small>';
    };
  } catch (e) { /* sin internet: se juega igual */ }
}
