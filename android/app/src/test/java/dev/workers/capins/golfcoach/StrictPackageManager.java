package dev.workers.capins.golfcoach;

import android.content.ComponentName;
import android.content.pm.*;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.*;
import org.robolectric.shadows.ShadowApplicationPackageManager;

/** A real phone refuses to switch on a screen the manifest does not list, and the app stops. The simulated one lets it through, so refuse here. */
@Implements(className = "android.app.ApplicationPackageManager", isInAndroidSdk = false)
public class StrictPackageManager extends ShadowApplicationPackageManager {
    @Implementation @Override protected void setComponentEnabledSetting(ComponentName c, int state, int flags) {
        if (c.getClassName().startsWith("org.robolectric.")) { super.setComponentEnabledSetting(c, state, flags); return; } // the simulator's own parts
        try {
            PackageInfo p = RuntimeEnvironment.getApplication().getPackageManager().getPackageInfo(c.getPackageName(), PackageManager.GET_ACTIVITIES | PackageManager.GET_SERVICES | PackageManager.GET_RECEIVERS | PackageManager.GET_PROVIDERS | PackageManager.MATCH_DISABLED_COMPONENTS);
            for (ComponentInfo[] l : new ComponentInfo[][] {p.activities, p.services, p.receivers, p.providers}) if (l != null) for (ComponentInfo i : l) if (i.name.equals(c.getClassName())) { super.setComponentEnabledSetting(c, state, flags); return; }
        } catch (PackageManager.NameNotFoundException e) { }
        throw new IllegalArgumentException("Component class " + c.getClassName() + " does not exist in " + c.getPackageName());
    }
}
