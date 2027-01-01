package dev.workers.capins.golfcoach;

import android.app.Application;
import android.content.Context;
import android.os.Build;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** If the app stops on an error, keeps the reason on the phone so the next opening can show it. Nothing is sent anywhere. */
public class App extends Application {
    static File report(Context c) { return new File(c.getFilesDir(), "stopped.txt"); }

    @Override protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        Thread.UncaughtExceptionHandler usual = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try (FileOutputStream out = new FileOutputStream(report(this))) {
                out.write(("Android " + Build.VERSION.RELEASE + ", " + Build.MODEL + "\n" + Log.getStackTraceString(error)).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) { }
            if (usual != null) usual.uncaughtException(thread, error);
        });
    }
}
