package dev.workers.capins.golfcoach;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.content.ComponentName;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.*;
import android.net.Uri;
import android.os.Looper;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLooper;

/** Opens the app the way a tap on its icon does. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {28, 36}, shadows = StrictPackageManager.class)
public class LaunchTest {
    private void browser(boolean trusted) throws Exception {
        ShadowPackageManagerHelper.add("com.android.chrome", trusted);
    }

    private Intent open() {
        org.robolectric.shadows.ShadowLog.stream = System.out;
        ActivityController<Open> c = Robolectric.buildActivity(Open.class, new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)).setup();
        c.get().onEnterAnimationComplete();
        Intent i = null;
        for (int n = 0; n < 40 && i == null; n++) { shadowOf(Looper.getMainLooper()).idle(); ShadowLooper.runUiThreadTasksIncludingDelayedTasks(); i = shadowOf(c.get()).getNextStartedActivity(); try { Thread.sleep(25); } catch (InterruptedException e) { } }
        System.out.println("started " + i + " extras " + (i == null || i.getExtras() == null ? null : i.getExtras().keySet()));
        c.pause().stop().destroy(); // the app counts its open screens
        return i;
    }

    @Test public void opensWithChrome() throws Exception { browser(true); assertEquals("https://golf-coach.capins.workers.dev/", open().getDataString()); }

    @Test public void opensWithSamsungInternet() throws Exception {
        ShadowPackageManagerHelper.add("com.sec.android.app.sbrowser", true);
        Intent i = open();
        assertEquals("https://golf-coach.capins.workers.dev/", i.getDataString());
        assertEquals("com.sec.android.app.sbrowser", i.getPackage());
    }

    @Test public void offersSiteSettings() throws Exception {
        browser(true); open();
        assertEquals(1, RuntimeEnvironment.getApplication().getSystemService(android.content.pm.ShortcutManager.class).getDynamicShortcuts().size());
    }

    @Test public void opensWithAPlainBrowser() throws Exception { browser(false); assertEquals("https://golf-coach.capins.workers.dev/", open().getDataString()); }

    @Test public void opensWithNoBrowser() { open(); }

    @Test public void showsWhyItStopped() throws Exception {
        browser(true);
        android.app.Application app = RuntimeEnvironment.getApplication();
        Thread.getDefaultUncaughtExceptionHandler().uncaughtException(new Thread(), new IllegalStateException("made up"));
        assertTrue(App.report(app).exists());
        assertNull(open());
        assertFalse(App.report(app).exists());
        assertEquals("https://golf-coach.capins.workers.dev/", open().getDataString());
    }
}
