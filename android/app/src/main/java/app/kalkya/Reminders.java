package app.kalkya;
import android.app.*; import android.content.*; import org.json.JSONObject; import java.util.Calendar;
/** Evening reminder, and a night one only when something is still needed. Each asks the server what to say. */
public class Reminders extends BroadcastReceiver {
    static void schedule(Context c) {
        SharedPreferences p = Net.prefs(c); if (p.getString("token", "").isEmpty()) return;
        set(c, 1, p.getString("evening", "18:00")); set(c, 2, p.getString("night", "21:00"));
    }
    private static PendingIntent intent(Context c, int which) { return PendingIntent.getBroadcast(c, which, new Intent(c, Reminders.class).setAction("app.kalkya.REMIND" + which).putExtra("which", which), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
    private static void set(Context c, int which, String time) {
        String[] t = time.split(":"); Calendar k = Calendar.getInstance(); k.set(Calendar.HOUR_OF_DAY, Integer.parseInt(t[0])); k.set(Calendar.MINUTE, Integer.parseInt(t[1])); k.set(Calendar.SECOND, 0);
        if (k.getTimeInMillis() <= System.currentTimeMillis()) k.add(Calendar.DATE, 1);
        c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, k.getTimeInMillis(), intent(c, which));
    }
    static void cancel(Context c) { AlarmManager a = c.getSystemService(AlarmManager.class); a.cancel(intent(c, 1)); a.cancel(intent(c, 2)); }
    @Override public void onReceive(Context c, Intent i) {
        schedule(c); int which = i.getIntExtra("which", 0); if (which == 0) { FamilyCheck.start(c); return; }
        PendingResult r = goAsync();
        new Thread(() -> { try { JSONObject n = Net.get(c, "/reminder").optJSONObject(which == 1 ? "evening" : "night"); if (n != null) Net.notify(c, "meals", which, n.getString("title"), n.getString("text")); }
            catch (Exception e) { if (which == 1) Net.notify(c, "meals", 1, "Plan tomorrow's meals?", "Open the app to see the suggestions."); } finally { r.finish(); } }).start();
    }
}
