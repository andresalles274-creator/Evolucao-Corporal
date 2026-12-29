package br.com.andre22bodybuilder.evolucaocorporal;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONObject;
import java.util.Collections;

final class NativePushBridge {
    private static final String ORIGIN = "https://andresalles274-creator.github.io";
    private static final String PATH = "/Evolucao-Corporal/";
    private static final int REQUEST = 1671;
    private final Activity activity;
    private final SharedPreferences prefs;
    private JavaScriptReplyProxy pending;
    private String pendingId, pendingUser;

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("ec_native_push", Context.MODE_PRIVATE);
    }
    NativePushBridge(Activity activity, WebView webView) {
        this.activity = activity;
        prefs = preferences(activity);
        // Retire the synthetic pilot identity without affecting real account registrations.
        if ("00000000-0000-4000-8000-000000000001".equals(prefs.getString("user", ""))) {
            prefs.edit().remove("user").remove("token").apply();
            activity.getSystemService(NotificationManager.class).cancelAll();
        }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(webView, "ECNativePush", Collections.singleton(ORIGIN),
            (view, message, sourceOrigin, isMainFrame, reply) -> {
                if (!isMainFrame || !ORIGIN.equals(sourceOrigin.toString())
                    || !BodyScanRoute.trustedPage(view.getUrl())) return;
                try {
                    JSONObject value = new JSONObject(message.getData());
                    String id = value.getString("id");
                    String user = value.optString("user");
                    if (!user.matches("[0-9a-fA-F-]{36}") || id.length() > 100) return;
                    String action = value.getString("action");
                    if ("disable".equals(action)) disable(user, id, reply);
                    else if ("status".equals(action)) {
                        if (!user.equals(prefs.getString("user", ""))) {
                            // An explicitly different account cannot inherit the previous student's notifications.
                            revokeLocal();
                            send(reply, id, "off", null);
                        } else if (!allowed()) send(reply, id, "denied", null);
                        else token(user, id, reply, false);
                    } else if ("enable".equals(action)) {
                        if (pending != null) { send(reply, id, "busy", null); return; }
                        if (Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                                != PackageManager.PERMISSION_GRANTED) {
                            pending = reply; pendingId = id; pendingUser = user;
                            activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST);
                        } else if (allowed()) token(user, id, reply, true);
                        else send(reply, id, "denied", null);
                    }
                } catch (Exception ignored) { /* malformed messages never cross the bridge */ }
            });
    }
    private boolean allowed() {
        NotificationManager nm = activity.getSystemService(NotificationManager.class);
        EcMessagingService.channel(activity);
        android.app.NotificationChannel c = nm.getNotificationChannel(EcMessagingService.CHANNEL);
        return nm.areNotificationsEnabled() && c != null && c.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }
    void permissionResult(int code) {
        if (code != REQUEST || pending == null) return;
        JavaScriptReplyProxy reply = pending; String id = pendingId, user = pendingUser;
        pending = null; pendingId = null; pendingUser = null;
        if (allowed()) token(user, id, reply, true);
        else send(reply, id, "denied", null);
    }
    private void token(String user, String id, JavaScriptReplyProxy reply, boolean enable) {
        try {
            FirebaseMessaging fm = FirebaseMessaging.getInstance();
            if (enable) {
                prefs.edit().putString("user", user).apply();
                fm.setAutoInitEnabled(true);
            }
            fm.getToken().addOnCompleteListener(activity, task -> {
                if (task.isSuccessful() && user.equals(prefs.getString("user", ""))) {
                    String t = task.getResult();
                    prefs.edit().putString("token", t).apply();
                    send(reply, id, "ready", t);
                } else send(reply, id, "error", null);
            });
        } catch (Exception e) { send(reply, id, "error", null); }
    }
    private void revokeLocal() {
        if (prefs.getString("user", "").isEmpty()) return;
        prefs.edit().remove("user").remove("token").apply();
        activity.getSystemService(NotificationManager.class).cancelAll();
        try {
            FirebaseMessaging fm = FirebaseMessaging.getInstance();
            fm.setAutoInitEnabled(false);
            fm.deleteToken();
        } catch (Exception ignored) {}
    }
    private void disable(String user, String id, JavaScriptReplyProxy reply) {
        String token = user.equals(prefs.getString("user", "")) ? prefs.getString("token", "") : "";
        revokeLocal();
        send(reply, id, "off", token);
    }
    private void send(JavaScriptReplyProxy reply, String id, String status, String token) {
        try {
            JSONObject obj = new JSONObject().put("id", id).put("status", status);
            if (token != null) obj.put("token", token);
            reply.postMessage(obj.toString());
        } catch (Exception ignored) { /* page closed or changed */ }
    }
}
