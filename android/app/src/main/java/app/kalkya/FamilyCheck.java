package app.kalkya;
import android.app.job.*; import android.content.*; import org.json.*;
/** Looks for new family suggestions about every 15 minutes while the app is closed. */
public class FamilyCheck extends JobService {
    static void start(Context c) { if (Net.prefs(c).getString("token", "").isEmpty()) return; JobScheduler s = c.getSystemService(JobScheduler.class); if (s.getPendingJob(7) == null) s.schedule(new JobInfo.Builder(7, new ComponentName(c, FamilyCheck.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60 * 1000L).build()); }
    static void stop(Context c) { c.getSystemService(JobScheduler.class).cancel(7); }
    @Override public boolean onStartJob(JobParameters p) {
        new Thread(() -> { try { SharedPreferences s = Net.prefs(this); JSONObject f = Net.get(this, "/feed?since=" + s.getInt("seen", 0)); JSONArray a = f.getJSONArray("items"); boolean first = !s.contains("seen"); s.edit().putInt("seen", f.getInt("feedN")).apply();
            if (!first && a.length() > 0 && !MainActivity.visible) { StringBuilder b = new StringBuilder(); for (int i = 0; i < a.length(); i++) b.append(i > 0 ? "\n" : "").append(a.getJSONObject(i).getString("text")); Net.notify(this, "family", 3, "From your family", b.toString()); } } catch (Exception ignored) { } finally { jobFinished(p, false); } }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return true; }
}
