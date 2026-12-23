package app.kalkya;
import android.app.*; import android.content.*; import org.json.JSONObject;
import java.io.*; import java.net.*; import java.nio.charset.StandardCharsets;
/** Small shared helpers: saved session, server calls, notifications. */
final class Net {
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("kalkya", Context.MODE_PRIVATE); }
    static JSONObject get(Context c, String path) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.BASE + "/api" + path).openConnection();
        h.setConnectTimeout(6000); h.setReadTimeout(6000); h.setRequestProperty("Authorization", "Bearer " + prefs(c).getString("token", ""));
        try {
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[4096]; int n; InputStream in = h.getInputStream();
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            return new JSONObject(new String(o.toByteArray(), StandardCharsets.UTF_8));
        } finally { h.disconnect(); }
    }
    static void notify(Context c, String channel, int id, String title, String text) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("meals", "Meal reminders", NotificationManager.IMPORTANCE_HIGH));
        m.createNotificationChannel(new NotificationChannel("family", "Family suggestions", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        m.notify(id, new Notification.Builder(c, channel).setSmallIcon(R.drawable.ic_note).setColor(0xFF17573A).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(open).setAutoCancel(true).build());
    }
}
