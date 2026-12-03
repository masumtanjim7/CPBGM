package app.pmsfasttrack.budget;

import android.app.Activity;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int BACKGROUND = Color.rgb(16,20,21);
    private static final int ACCENT = Color.rgb(255,102,114);
    private static final int EXPORT_REQUEST = 23;
    private static final String ASSET_ORIGIN = "https://appassets.androidplatform.net";
    private static final Set<String> HTML_ROUTES = new HashSet<>(Arrays.asList("/", "/index.html", "/privacy"));
    private static final Set<String> ASSETS = new HashSet<>(Arrays.asList("/styles.css","/app.js","/ledger.js","/icons.js","/mobile.js",
            "/manifest.webmanifest","/assets/pms-icon-64.png","/assets/pms-icon-192.png","/assets/pms-icon-512.png",
            "/market.js"));
    private static final String WIDGET_ORIGIN = "https://www.tradingview-widget.com";

    private final String origin = BuildConfig.WEB_ORIGIN.isEmpty() ? ASSET_ORIGIN : BuildConfig.WEB_ORIGIN;
    private WebView web;
    private FrameLayout intro;
    private ImageView logo;
    private ProgressBar progress;
    private TextView headline;
    private TextView description;
    private Button retry;
    private byte[] pendingExport;
    private long started;
    private int loadAttempt;
    private boolean showingApp;
    private boolean waitingForPage;
    private boolean issuedLaunch;
    private boolean inAppBrowser;
    private boolean redirectLaunch;
    private final Runnable timeout = () -> { if (waitingForPage) showError(!isOnline()); };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BACKGROUND);
        root.setOnApplyWindowInsetsListener((view,insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                var bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                var ime = insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(bars.left,bars.top,bars.right,Math.max(bars.bottom,ime.bottom));
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        web = new WebView(this);
        web.setBackgroundColor(BACKGROUND);
        root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        configureWebView();
        intro = createIntro();
        root.addView(intro,new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::back);
        }
        if (state!=null) pendingExport=state.getByteArray("pendingExport");
        begin();
    }

    private int dp(float value) {
        return (int)(value*getResources().getDisplayMetrics().density+0.5f);
    }

    private TextView text(float size,int color,boolean bold) {
        TextView view = new TextView(this);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP,size);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        if (bold) view.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        return view;
    }

    private FrameLayout createIntro() {
        FrameLayout frame = new FrameLayout(this);
        GradientDrawable glow = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{BACKGROUND,Color.rgb(31,22,24),BACKGROUND});
        frame.setBackground(glow);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER);
        column.setPadding(dp(24),dp(24),dp(24),dp(24));
        FrameLayout.LayoutParams centered = new FrameLayout.LayoutParams(-1,-2,Gravity.CENTER);
        frame.addView(column,centered);
        logo=new ImageView(this);
        logo.setImageResource(R.drawable.pms_launcher);
        logo.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        GradientDrawable logoOutline = new GradientDrawable();
        logoOutline.setColor(Color.TRANSPARENT);
        logoOutline.setCornerRadius(dp(26));
        logo.setBackground(logoOutline);
        logo.setClipToOutline(true);
        column.addView(logo,new LinearLayout.LayoutParams(dp(119),dp(119)));
        headline=text(27,Color.WHITE,true);
        headline.setAccessibilityHeading(true);
        LinearLayout.LayoutParams titleLayout=new LinearLayout.LayoutParams(-1,-2);
        titleLayout.topMargin=dp(20);
        column.addView(headline,titleLayout);
        description=text(15,Color.rgb(188,191,192),false);
        LinearLayout.LayoutParams descLayout=new LinearLayout.LayoutParams(-1,-2);
        descLayout.topMargin=dp(7);
        column.addView(description,descLayout);
        progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(true);
        progress.setIndeterminateTintList(ColorStateList.valueOf(ACCENT));
        LinearLayout.LayoutParams progressLayout=new LinearLayout.LayoutParams(dp(110),dp(6));
        progressLayout.topMargin=dp(20);
        column.addView(progress,progressLayout);
        retry=new Button(this);
        retry.setText(R.string.retry);
        retry.setAllCaps(false);
        retry.setTextColor(BACKGROUND);
        retry.setBackgroundTintList(ColorStateList.valueOf(ACCENT));
        retry.setOnClickListener(v->begin());
        LinearLayout.LayoutParams retryLayout=new LinearLayout.LayoutParams(dp(142),dp(51));
        retryLayout.topMargin=dp(16);
        column.addView(retry,retryLayout);
        return frame;
    }

    private boolean isOnline() {
        ConnectivityManager service=getSystemService(ConnectivityManager.class);
        NetworkCapabilities caps=service.getNetworkCapabilities(service.getActiveNetwork());
        return caps!=null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private void begin() {
        if (!isOnline()) { showError(true); return; }
        int attempt=++loadAttempt;
        showingApp=false;
        waitingForPage=true;
        issuedLaunch=false;
        inAppBrowser=false;
        redirectLaunch=false;
        started=SystemClock.uptimeMillis();
        intro.animate().cancel();
        intro.setVisibility(View.VISIBLE);
        intro.setAlpha(1);
        headline.setText(R.string.app_name);
        description.setText(R.string.starting);
        retry.setVisibility(View.GONE);
        progress.setVisibility(View.VISIBLE);
        logo.animate().cancel();
        logo.setAlpha(0.18f);
        logo.setScaleX(0.79f);
        logo.setScaleY(0.79f);
        logo.setTranslationY(dp(12));
        logo.animate().alpha(1).scaleX(1).scaleY(1).translationY(0).setDuration(640).start();
        intro.removeCallbacks(timeout);
        intro.postDelayed(timeout,18000);
        new Thread(()->{
            String destination=readLaunchDestination();
            runOnUiThread(()->{
                if (isDestroyed() || attempt!=loadAttempt || !waitingForPage) return;
                if (destination==null) {
                    showError(!isOnline());
                    return;
                }
                redirectLaunch=!destination.isEmpty();
                inAppBrowser=redirectLaunch;
                issuedLaunch=true;
                web.loadUrl(inAppBrowser ? destination : origin+"/?launch="+attempt+"#budget");
            });
        },"pms-launch-settings").start();
    }

    private static boolean securePage(Uri uri) {
        return "https".equals(uri.getScheme()) && uri.getHost()!=null && uri.getUserInfo()==null;
    }

    private String readLaunchDestination() {
        HttpURLConnection connection=null;
        try {
            connection=(HttpURLConnection)new URL(BuildConfig.CONTROL_ORIGIN+"/api/config").openConnection();
            connection.setConnectTimeout(4000);
            connection.setReadTimeout(3500);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept","application/json");
            if (connection.getResponseCode()!=200) return null;
            try (InputStream input=connection.getInputStream()) {
                ByteArrayOutputStream output=new ByteArrayOutputStream();
                byte[] bytes=new byte[2048];
                for (int read; (read=input.read(bytes))!=-1;) {
                    if (output.size()+read>8192) return null;
                    output.write(bytes,0,read);
                }
                Object configured=new JSONObject(new String(output.toByteArray(),StandardCharsets.UTF_8)).opt("redirectUrl");
                if (!(configured instanceof String)) return null;
                String value=(String)configured;
                if (value.isEmpty()) return "";
                Uri destination=Uri.parse(value);
                return securePage(destination) && !isBudgetPage(destination) ? value : null;
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection!=null) connection.disconnect();
        }
    }

    private void showError(boolean offline) {
        showingApp=false;
        waitingForPage=false;
        intro.removeCallbacks(timeout);
        web.stopLoading();
        intro.animate().cancel();
        intro.setVisibility(View.VISIBLE);
        intro.setAlpha(1);
        headline.setText(offline ? R.string.offline_title : R.string.unavailable_title);
        description.setText(offline ? R.string.offline_message : R.string.unavailable_message);
        progress.setVisibility(View.GONE);
        retry.setVisibility(View.VISIBLE);
    }

    private void finishLaunch(String url) {
        int attempt=loadAttempt;
        Uri uri=Uri.parse(url);
        if (!waitingForPage || !issuedLaunch || !securePage(uri)) return;
        if (redirectLaunch && isBudgetPage(uri)) {
            showError(false);
            return;
        }
        if (!inAppBrowser && !String.valueOf(attempt).equals(uri.getQueryParameter("launch"))) return;
        intro.postDelayed(()->{
            if (!waitingForPage || attempt!=loadAttempt || isDestroyed()) return;
            waitingForPage=false;
            showingApp=true;
            if (redirectLaunch) web.clearHistory();
            intro.removeCallbacks(timeout);
            intro.animate().alpha(0).setDuration(155).withEndAction(()->intro.setVisibility(View.GONE)).start();
        },Math.max(0,850-(SystemClock.uptimeMillis()-started)));
    }

    private boolean sameOrigin(Uri uri) {
        Uri expected=Uri.parse(origin);
        return "https".equals(uri.getScheme()) && expected.getHost().equalsIgnoreCase(uri.getHost())
                && expected.getPort()==uri.getPort() && uri.getUserInfo()==null;
    }

    private boolean isBudgetPage(Uri uri) {
        if (ASSET_ORIGIN.equalsIgnoreCase("https://"+uri.getHost())) return true;
        Uri control=Uri.parse(BuildConfig.CONTROL_ORIGIN);
        String path=uri.getPath();
        return control.getHost().equalsIgnoreCase(uri.getHost()) && control.getPort()==uri.getPort()
                && (path==null || path.isEmpty() || HTML_ROUTES.contains(path));
    }

    private void configureWebView() {
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        web.setOnLongClickListener(view->{
            WebView.HitTestResult hit=web.getHitTestResult();
            return hit==null || hit.getType()!=WebView.HitTestResult.EDIT_TEXT_TYPE;
        });
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web,"PmsFiles",Collections.singleton(origin),
                    (view,message,source,isMain,reply)->{
                        if (isMain && sameOrigin(source) && message.getData()!=null) requestExport(message.getData());
                    });
        }
        WebViewAssetLoader loader=new WebViewAssetLoader.Builder().addPathHandler("/",this::bundledResponse).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request) {
                return ASSET_ORIGIN.equals(origin) ? loader.shouldInterceptRequest(request.getUrl()) : null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request) {
                Uri uri=request.getUrl();
                if (!request.isForMainFrame()) return false;
                if (redirectLaunch && isBudgetPage(uri)) {
                    showError(false);
                    return true;
                }
                if (sameOrigin(uri) && HTML_ROUTES.contains(uri.getPath())) return false;
                if (securePage(uri) && (inAppBrowser || request.hasGesture())) {
                    inAppBrowser=true;
                    return false;
                }
                return true;
            }
            @Override public void onPageFinished(WebView view,String url) { finishLaunch(url); }
            @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error) {
                if (request.isForMainFrame() && (waitingForPage || redirectLaunch && showingApp)) showError(!isOnline());
            }
            @Override public void onReceivedHttpError(WebView view,WebResourceRequest request,WebResourceResponse response) {
                if (request.isForMainFrame() && (waitingForPage || redirectLaunch && showingApp)) showError(false);
            }
        });
    }

    private WebResourceResponse bundledResponse(String rawPath) {
        String path="/"+rawPath;
        boolean market=path.equals("/market-frame");
        if (path.equals("/api/config")) return response("application/json",200,new ByteArrayInputStream(
                "{\"marketEnabled\":true,\"marketMode\":\"widget\",\"notice\":\"\",\"privacyEmail\":\"\",\"nativeApp\":true}"
                        .getBytes(StandardCharsets.UTF_8)),false);
        if (!market && !HTML_ROUTES.contains(path) && !ASSETS.contains(path)) return response("text/plain",404,
                new ByteArrayInputStream(new byte[0]),false);
        String file=market ? "market.html" : HTML_ROUTES.contains(path) ? "index.html" : rawPath;
        String mime=file.endsWith(".html") ? "text/html" : file.endsWith(".css") ? "text/css" :
                file.endsWith(".js") ? "text/javascript" : file.endsWith(".png") ? "image/png" : "application/manifest+json";
        try { return response(mime,200,getAssets().open("web/"+file),market); }
        catch (Exception ignored) { return response("text/plain",404,new ByteArrayInputStream(new byte[0]),false); }
    }

    private WebResourceResponse response(String type,int code,InputStream stream,boolean market) {
        Map<String,String> headers=new HashMap<>();
        headers.put("X-Content-Type-Options","nosniff");
        headers.put("Referrer-Policy","no-referrer");
        headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                +"img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; "
                +"frame-src "+(market?WIDGET_ORIGIN:"'self'")+"; frame-ancestors "+(market?"'self'":"'none'"));
        return new WebResourceResponse(type,type.equals("image/png") ? null : "UTF-8",code,
                code==200 ? "OK" : "Not Found",headers,stream);
    }

    private void requestExport(String message) {
        if (pendingExport!=null || message.length()>1_200_000) return;
        try {
            JSONObject data = new JSONObject(message);
            String name=data.getString("name");
            if (!name.matches("pms-report-[0-9]{4}-[0-9]{2}\\.csv|pms-savings-reminder\\.ics")) return;
            pendingExport=data.getString("body").getBytes(StandardCharsets.UTF_8);
            Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(name.endsWith(".csv") ? "text/csv" : "text/calendar");
            intent.putExtra(Intent.EXTRA_TITLE,name);
            startActivityForResult(intent,EXPORT_REQUEST);
        } catch (Exception ignored) {
            pendingExport=null;
            Toast.makeText(this,R.string.export_failed,Toast.LENGTH_SHORT).show();
        }
    }

    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if (request!=EXPORT_REQUEST) return;
        byte[] export=pendingExport;
        pendingExport=null;
        if (export==null || result!=RESULT_OK || data==null || data.getData()==null) return;
        try (OutputStream output=getContentResolver().openOutputStream(data.getData())) {
            if (output==null) throw new java.io.IOException();
            output.write(export);
            Toast.makeText(this,R.string.export_saved,Toast.LENGTH_SHORT).show();
        } catch (Exception ignored) {
            Toast.makeText(this,R.string.export_failed,Toast.LENGTH_SHORT).show();
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (pendingExport!=null && pendingExport.length<300_000) state.putByteArray("pendingExport",pendingExport);
    }
    private void back() {
        if (showingApp && web.canGoBack()) web.goBack();
        else finish();
    }
    @Override public void onBackPressed() { back(); }
    @Override protected void onDestroy() {
        intro.removeCallbacks(timeout);
        web.destroy();
        super.onDestroy();
    }
}
