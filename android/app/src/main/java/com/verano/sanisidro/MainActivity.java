package com.verano.sanisidro;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
    private WebView web;
    private Uri apkUri;
    private volatile boolean downloading = false;
    private static final String HOST = "appassets.androidplatform.net";
    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("html", "text/html"); MIME.put("js", "text/javascript"); MIME.put("css", "text/css");
        MIME.put("json", "application/json"); MIME.put("png", "image/png"); MIME.put("jpg", "image/jpeg");
        MIME.put("svg", "image/svg+xml"); MIME.put("txt", "text/plain");
    }

    private WebResourceResponse asset(Uri u) {
        if (!HOST.equals(u.getHost())) return null;
        String path = u.getPath();
        if (path == null || !path.startsWith("/assets/")) return null;
        path = path.substring("/assets/".length());
        String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase();
        String mime = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
        try {
            InputStream in = getAssets().open(path);
            return new WebResourceResponse(mime, "utf-8", in);
        } catch (IOException e) {
            WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", null);
            r.setStatusCodeAndReasonPhrase(404, "Not Found");
            return r;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        setContentView(web);
        hideBars();

        // El juego se sirve desde el propio APK con una dirección https local,
        // así los módulos de JavaScript y el guardado (localStorage) funcionan sin internet.
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return asset(request.getUrl());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOST.equals(u.getHost())) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, u));
                return true;
            }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.setBackgroundColor(0xFF0D1117);
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");
    }

    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    @Override
    protected void onPause() {
        super.onPause();
        // Pausa el juego (y lo guarda) al salir de la app.
        web.evaluateJavascript("try{const g=window.__game;if(g){g.audio&&g.audio.setActive(false);if(g.started){if(!g.paused&&!g.openScreen)g.pause();g.save();}}}catch(e){}", null);
        web.onPause();
        // detiene el juego por completo (sonido, animación y temporizadores) mientras la app no está en pantalla
        web.pauseTimers();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.resumeTimers();
        web.onResume();
        web.evaluateJavascript("try{const g=window.__game;g&&g.audio&&g.audio.setActive(true);}catch(e){}", null);
        hideBars();
        if (apkUri != null && canInstall()) install();
    }

    @Override
    public void onBackPressed() {
        // El botón atrás abre o cierra la pausa en lugar de salir.
        web.evaluateJavascript("(function(){const g=window.__game;if(!g||!g.started)return 'exit';if(g.openScreen){g.closeScreens();return 'ok';}if(g.paused){g.resume();return 'ok';}g.pause();return 'ok';})()",
                v -> { if (v != null && v.contains("exit")) finish(); });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    // ---------- actualizaciones desde GitHub Releases ----------
    private boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
    }

    private static final int REQ_INSTALL = 77;

    private void install() {
        if (!canInstall()) {
            js("window.onUpdStage&&window.onUpdStage('Activa «Permitir de esta fuente» para Verano en San Isidro y vuelve al juego.')");
            Toast.makeText(this, "Permite instalar apps de esta fuente y vuelve al juego.", Toast.LENGTH_LONG).show();
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            } catch (Exception e) {
                startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS));
            }
            return;
        }
        Uri uri = apkUri;
        apkUri = null;
        js("window.onUpdStage&&window.onUpdStage('Descarga completa. Abriendo el instalador de Android...')");
        // ACTION_INSTALL_PACKAGE nos devuelve si la instalación se hizo o no
        Intent i = new Intent(Intent.ACTION_INSTALL_PACKAGE);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.putExtra(Intent.EXTRA_RETURN_RESULT, true);
        i.putExtra(Intent.EXTRA_INSTALLER_PACKAGE_NAME, getPackageName());
        try {
            startActivityForResult(i, REQ_INSTALL);
        } catch (Exception e) {
            try {
                Intent v = new Intent(Intent.ACTION_VIEW);
                v.setDataAndType(uri, "application/vnd.android.package-archive");
                v.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(v);
            } catch (Exception e2) {
                js("window.onUpdError&&window.onUpdError(" + JSONObject.quote("no se pudo abrir el instalador: " + e2.getMessage()) + ")");
            }
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != REQ_INSTALL) return;
        if (res == RESULT_OK) return; // Android reinicia la app con la versión nueva
        int code = data != null ? data.getIntExtra("android.intent.extra.INSTALL_RESULT", 0) : 0;
        String why = res == RESULT_CANCELED && code == 0 ? "la instalación se canceló o Android la rechazó" : "Android no pudo instalarla (código " + code + ")";
        js("window.onUpdError&&window.onUpdError(" + JSONObject.quote(why) + ")");
    }

    public class Bridge {
        @JavascriptInterface public int versionCode() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public String versionName() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public String repo() { return BuildConfig.GITHUB_REPO; }

        @JavascriptInterface
        public void openUrl(final String url) {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
                catch (Exception e) { Toast.makeText(MainActivity.this, "No hay navegador para abrir el enlace.", Toast.LENGTH_LONG).show(); }
            });
        }

        @JavascriptInterface
        public void downloadUpdate(final String url) {
            if (downloading) return;
            downloading = true;
            new Thread(() -> {
                File f = ApkProvider.file(MainActivity.this);
                try {
                    HttpURLConnection c = null;
                    String u = url;
                    for (int i = 0; i < 6; i++) { // GitHub redirige a su servidor de archivos
                        c = (HttpURLConnection) new URL(u).openConnection();
                        c.setInstanceFollowRedirects(false);
                        c.setConnectTimeout(20000);
                        c.setReadTimeout(30000);
                        int code = c.getResponseCode();
                        if (code >= 300 && code < 400) { u = new URL(new URL(u), c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
                        if (code != 200) throw new IOException("HTTP " + code);
                        break;
                    }
                    long total = c.getContentLengthLong();
                    try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f)) {
                        byte[] buf = new byte[65536];
                        long done = 0; int n, last = -1;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            done += n;
                            int pct = total > 0 ? (int) (done * 100 / total) : -1;
                            if (pct != last) { last = pct; js("window.onUpdProgress&&window.onUpdProgress(" + pct + ")"); }
                        }
                    }
                    if (total > 0 && f.length() != total) throw new IOException("descarga incompleta");
                    if (f.length() < 100000) throw new IOException("el archivo descargado no es un APK");
                    apkUri = Uri.parse("content://" + getPackageName() + ".apk/update.apk");
                    runOnUiThread(MainActivity.this::install);
                } catch (Exception e) {
                    js("window.onUpdError&&window.onUpdError(" + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
                } finally {
                    downloading = false;
                }
            }).start();
        }
    }

    private void js(String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }
}
