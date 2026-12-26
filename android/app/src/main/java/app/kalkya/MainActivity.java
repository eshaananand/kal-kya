package app.kalkya;
import android.Manifest; import android.app.Activity; import android.content.*; import android.content.pm.PackageManager; import android.graphics.Color; import android.net.Uri; import android.os.*; import android.speech.*; import android.speech.tts.*; import android.view.*; import android.webkit.*; import org.json.JSONObject; import java.util.*;
/** Thin shell around the web app: mic, speech, notifications. Everything else updates from the server. */
public class MainActivity extends Activity {
    static volatile boolean visible;
    private int bar = Color.rgb(241, 238, 245); private WebView web; private SpeechRecognizer rec; private boolean listening; private TextToSpeech tts; private boolean ttsReady; private final Handler main = new Handler(Looper.getMainLooper());
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); bar = Net.prefs(this).getInt("bar", bar); web = new WebView(this); web.setBackgroundColor(bar); setContentView(web);
        web.setOnApplyWindowInsetsListener((v, in) -> { if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime()); v.setPadding(0, 0, 0, 0); ((ViewGroup.MarginLayoutParams) v.getLayoutParams()).setMargins(0, i.top, 0, i.bottom); v.requestLayout(); getWindow().getDecorView().setBackgroundColor(bar); return WindowInsets.CONSUMED; } return in; });
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setTextZoom(100); s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { if (r.getUrl().toString().startsWith(BuildConfig.BASE + "/")) return false; try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException ignored) { } return true; }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='font:18px sans-serif;padding:40px 24px;background:#f1eef5;color:#2b1a35'><h2>You're offline</h2><p>Connect to the internet and try again.</p><p><a style='display:inline-block;padding:14px 22px;background:#2b1a35;color:#fff;border-radius:14px;text-decoration:none' href='" + BuildConfig.BASE + "/'>Try again</a></p>", "text/html", "utf-8", null); }
        });
        setVolumeControlStream(android.media.AudioManager.STREAM_MUSIC);
        tts = new TextToSpeech(this, st -> { ttsReady = st == TextToSpeech.SUCCESS; if (ttsReady) { tts.setLanguage(new Locale("hi", "IN")); tts.setSpeechRate(1.0f); } });
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() { public void onStart(String i) { } public void onDone(String i) { send("spoken", ""); } public void onError(String i) { send("spoken", ""); } });
        if (b == null || web.restoreState(b) == null) web.loadUrl(BuildConfig.BASE + "/");
        if (Net.prefs(this).getBoolean("muted", false)) { muted = true; quiet(false); } // closed while listening last time
        Reminders.schedule(this); FamilyCheck.start(this);
    }
    private void send(String type, String data) { main.post(() -> web.evaluateJavascript("window.onNative&&onNative(" + JSONObject.quote(type) + "," + JSONObject.quote(data) + ")", null)); }
    private void listen() {
        if (!listening) return;
        if (rec == null) { rec = SpeechRecognizer.createSpeechRecognizer(this); rec.setRecognitionListener(new RecognitionListener() {
            public void onReadyForSpeech(Bundle p) { main.postDelayed(() -> { if (listening) quiet(true); }, 350); } // the first sound says "speak now"; later ones are only noise
            public void onBeginningOfSpeech() { } public void onRmsChanged(float r) { } public void onBufferReceived(byte[] b) { } public void onEndOfSpeech() { } public void onEvent(int t, Bundle p) { }
            public void onPartialResults(Bundle p) { String t = first(p); if (!t.isEmpty()) send("partial", t); }
            // The phone ends a phrase at each pause, so start again until the person taps stop.
            public void onResults(Bundle p) { String t = first(p); if (!t.isEmpty()) send("final", t); again(120); }
            public void onError(int e) { if (e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { listening = false; quiet(false); send("denied", ""); } else if (e == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || e == SpeechRecognizer.ERROR_CLIENT) { if (rec != null) { rec.destroy(); rec = null; } again(500); } else if (e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_SERVER) again(1500); else again(150); }
        }); }
        rec.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN").putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 6000L).putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName()));
    }
    // The phone's own listener makes a sound each time it starts, so media sound is off while the mic is on.
    private boolean muted;
    private void quiet(boolean on) {
        if (muted == on) return; android.media.AudioManager a = (android.media.AudioManager) getSystemService(AUDIO_SERVICE);
        try { if (on && a.isStreamMute(android.media.AudioManager.STREAM_MUSIC)) return; a.adjustStreamVolume(android.media.AudioManager.STREAM_MUSIC, on ? android.media.AudioManager.ADJUST_MUTE : android.media.AudioManager.ADJUST_UNMUTE, 0); muted = on; Net.prefs(this).edit().putBoolean("muted", on).apply(); } catch (RuntimeException ignored) { }
    }
    private void again(long ms) { if (listening) main.postDelayed(this::listen, ms); }
    private static String first(Bundle p) { ArrayList<String> l = p.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); return l == null || l.isEmpty() ? "" : l.get(0); }
    private void stopListening() { listening = false; if (rec != null) rec.stopListening(); main.postDelayed(() -> { if (!listening) quiet(false); }, 450); }
    class Bridge {
        @JavascriptInterface public void startListening() { main.post(() -> { if (!SpeechRecognizer.isRecognitionAvailable(MainActivity.this)) { send("nospeech", ""); return; } listening = true; if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1); else listen(); }); }
        @JavascriptInterface public void stopListening() { main.post(MainActivity.this::stopListening); }
        /** Volume is a share of the phone's own media volume, so it is never louder than the person chose. */
        @JavascriptInterface public void speakAt(String t, double volume) { main.post(() -> { quiet(false); Bundle o = new Bundle(); o.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, (float) Math.max(0, Math.min(1, volume))); if (!ttsReady || tts.speak(t, TextToSpeech.QUEUE_FLUSH, o, "s") != TextToSpeech.SUCCESS) send("spoken", ""); }); }
        @JavascriptInterface public void speak(String t) { main.post(() -> { quiet(false); if (!ttsReady || tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, "s") != TextToSpeech.SUCCESS) send("spoken", ""); }); }
        /** The phone's own dark setting, for "Same as phone". */
        @JavascriptInterface public boolean isDark() { return (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES; }
        @JavascriptInterface public void stopSpeaking() { main.post(() -> { if (tts != null) tts.stop(); }); }
        /** Kept natively too, so the phone never forgets the family if the page's own storage is cleared. */
        @JavascriptInterface public String getSession() { return Net.prefs(MainActivity.this).getString("token", ""); }
        @JavascriptInterface public void saveSession(String t) { main.post(() -> { SharedPreferences p = Net.prefs(MainActivity.this); boolean changed = !p.getString("token", "").equals(t); if (changed) p.edit().putString("token", t).remove("seen").apply(); if (t.isEmpty()) { Reminders.cancel(MainActivity.this); FamilyCheck.stop(MainActivity.this); return; } Reminders.schedule(MainActivity.this); FamilyCheck.start(MainActivity.this); }); }
        /** Asked only after the first meals are set, once the person knows what the reminder is for. */
        @JavascriptInterface public void askNotify() { main.post(() -> { if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2); }); }
        @JavascriptInterface public void setTimes(String e, String n) { if (e.matches("\\d\\d:\\d\\d") && n.matches("\\d\\d:\\d\\d")) { Net.prefs(MainActivity.this).edit().putString("evening", e).putString("night", n).apply(); Reminders.schedule(MainActivity.this); } }
        /** The strip behind the phone's clock follows the colour of the screen. */
        @JavascriptInterface public void bar(String c) { if (c.matches("#[0-9a-f]{6}")) main.post(() -> { bar = Color.parseColor(c); getWindow().getDecorView().setBackgroundColor(bar); web.setBackgroundColor(bar); boolean pale = Color.luminance(bar) > 0.4; View v = getWindow().getDecorView(); int f = v.getSystemUiVisibility(), l = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR; v.setSystemUiVisibility(pale ? f | l : f & ~l); Net.prefs(MainActivity.this).edit().putInt("bar", bar).apply(); if (Build.VERSION.SDK_INT < 35) { getWindow().setStatusBarColor(bar); getWindow().setNavigationBarColor(bar); } }); }
        @JavascriptInterface public void share(String t) { main.post(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), "Send with"))); }
    }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { if (code != 1) return; if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) listen(); else { listening = false; send("denied", ""); } }
    @Override public void onBackPressed() { web.evaluateJavascript("!!(window.onBack&&onBack())", v -> { if (!"true".equals(v)) moveTaskToBack(true); }); }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onResume() { super.onResume(); visible = true; web.onResume(); }
    @Override protected void onPause() { visible = false; if (listening) { stopListening(); web.evaluateJavascript("typeof stopMic==='function'&&stopMic()", null); } if (tts != null) tts.stop(); web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { if (rec != null) rec.destroy(); if (tts != null) tts.shutdown(); web.destroy(); super.onDestroy(); }
}
