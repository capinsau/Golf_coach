package dev.workers.capins.golfcoach;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.*;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/** Opens the coach. If it stopped on an error last time, shows why first. */
public class Open extends LauncherActivity {
    private String why;

    @Override protected void onCreate(Bundle state) {
        why = lastStop();
        super.onCreate(state);
        if (why != null && !isFinishing()) show();
    }

    @Override protected boolean shouldLaunchImmediately() { return why == null; }

    private String lastStop() {
        try {
            File f = App.report(this);
            if (f.exists()) { String s = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); f.delete(); if (!s.isEmpty()) return s; }
            if (Build.VERSION.SDK_INT < 30) return null;
            SharedPreferences seen = getSharedPreferences("stops", MODE_PRIVATE);
            long after = Math.max(seen.getLong("seen", 0), getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime);
            for (ApplicationExitInfo i : getSystemService(ActivityManager.class).getHistoricalProcessExitReasons(null, 0, 5)) {
                int r = i.getReason();
                if (i.getTimestamp() <= after || (r != ApplicationExitInfo.REASON_CRASH && r != ApplicationExitInfo.REASON_CRASH_NATIVE && r != ApplicationExitInfo.REASON_ANR && r != ApplicationExitInfo.REASON_INITIALIZATION_FAILURE)) continue;
                seen.edit().putLong("seen", i.getTimestamp()).apply();
                return "Android " + Build.VERSION.RELEASE + ", " + Build.MODEL + "\nreason " + r + ": " + i.getDescription();
            }
        } catch (Throwable ignored) { }
        return null;
    }

    private void show() {
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        LinearLayout all = new LinearLayout(this); all.setOrientation(LinearLayout.VERTICAL); all.setPadding(pad, pad * 3, pad, pad * 2); all.setBackgroundColor(getColor(R.color.back));
        all.addView(text(getString(R.string.stopped), 20));
        all.addView(button(R.string.copy, v -> { getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Swing coach", why)); Toast.makeText(this, R.string.copied, Toast.LENGTH_SHORT).show(); }));
        all.addView(button(R.string.again, v -> launchTwa()));
        all.addView(button(R.string.browser, v -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.site))).setPackage(null)); } catch (ActivityNotFoundException e) { Toast.makeText(this, R.string.none, Toast.LENGTH_LONG).show(); } }));
        TextView t = text(why, 12); t.setTextIsSelectable(true); all.addView(t);
        ScrollView s = new ScrollView(this); s.setBackgroundColor(getColor(R.color.back)); s.addView(all); setContentView(s);
    }

    private TextView text(String s, int size) { TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setTextColor(0xffedf2ee); t.setPadding(0, 0, 0, Math.round(16 * getResources().getDisplayMetrics().density)); return t; }

    private Button button(int s, View.OnClickListener go) { Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setOnClickListener(go); return b; }
}
