package com.verano.sanisidro;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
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

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
    private WebView web;
    private long downloadId = -1;
    private Uri apkUri;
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

        IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(onDownload, f, Context.RECEIVER_EXPORTED);
        else registerReceiver(onDownload, f);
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
        web.evaluateJavascript("try{const g=window.__game;if(g&&g.started){if(!g.paused&&!g.openScreen)g.pause();g.save();}}catch(e){}", null);
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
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
        unregisterReceiver(onDownload);
        web.destroy();
        super.onDestroy();
    }

    // ---------- actualizaciones desde GitHub Releases ----------
    private boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
    }

    private void install() {
        if (!canInstall()) {
            Toast.makeText(this, "Permite instalar apps de esta fuente y vuelve al juego.", Toast.LENGTH_LONG).show();
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            return;
        }
        Uri uri = apkUri;
        apkUri = null;
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
    }

    private final BroadcastReceiver onDownload = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent intent) {
            long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
            if (id != downloadId) return;
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            Uri u = dm.getUriForDownloadedFile(id);
            if (u == null) {
                Toast.makeText(MainActivity.this, "No se pudo descargar la actualización.", Toast.LENGTH_LONG).show();
                return;
            }
            apkUri = u;
            install();
        }
    };

    private class Bridge {
        @JavascriptInterface public int versionCode() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public String versionName() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public String repo() { return BuildConfig.GITHUB_REPO; }

        @JavascriptInterface
        public void downloadUpdate(String url) {
            runOnUiThread(() -> {
                File f = new File(getExternalFilesDir("updates"), "verano.apk");
                if (f.exists()) f.delete();
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url))
                        .setTitle("Verano en San Isidro")
                        .setDescription("Descargando actualización")
                        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                        .setMimeType("application/vnd.android.package-archive")
                        .setDestinationInExternalFilesDir(MainActivity.this, "updates", "verano.apk");
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                downloadId = dm.enqueue(r);
                Toast.makeText(MainActivity.this, "Descargando actualización...", Toast.LENGTH_SHORT).show();
            });
        }
    }
}
