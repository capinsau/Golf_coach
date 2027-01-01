package dev.workers.capins.golfcoach;

import static org.robolectric.Shadows.shadowOf;

import android.content.ComponentName;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.*;
import android.os.*;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.shadows.ShadowPackageManager;

final class ShadowPackageManagerHelper {
    static void add(String pkg, boolean trusted) throws Exception {
        ShadowPackageManager pm = shadowOf(RuntimeEnvironment.getApplication().getPackageManager());
        PackageInfo p = new PackageInfo(); p.packageName = pkg; p.versionName = "143.0"; p.versionCode = 700000000;
        p.applicationInfo = new ApplicationInfo(); p.applicationInfo.packageName = pkg; p.applicationInfo.enabled = true; p.signatures = new Signature[] {new Signature("00ff")};
        p.signingInfo = org.robolectric.shadow.api.Shadow.newInstanceOf(SigningInfo.class); shadowOf(p.signingInfo).setSignatures(p.signatures); pm.installPackage(p);
        ComponentName a = new ComponentName(pkg, pkg + ".Main"), s = new ComponentName(pkg, pkg + ".Tabs"); pm.addActivityIfNotPresent(a); pm.addServiceIfNotPresent(s);
        IntentFilter web = new IntentFilter(Intent.ACTION_VIEW); web.addCategory(Intent.CATEGORY_BROWSABLE); web.addCategory(Intent.CATEGORY_DEFAULT); web.addDataScheme("https"); web.addDataScheme("http"); pm.addIntentFilterForActivity(a, web);
        IntentFilter tabs = new IntentFilter("android.support.customtabs.action.CustomTabsService"); if (trusted) { tabs.addCategory("androidx.browser.trusted.category.TrustedWebActivities"); tabs.addCategory("androidx.browser.trusted.category.TrustedWebActivitySplashScreensV1"); tabs.addCategory("androidx.browser.trusted.category.LaunchSiteSettings"); } pm.addIntentFilterForService(s, tabs);
        // A browser that says yes to everything
        IBinder yes = new Binder() {
            @Override protected boolean onTransact(int code, Parcel in, Parcel out, int flags) {
                if (code == INTERFACE_TRANSACTION) { if (out != null) out.writeString("android.support.customtabs.ICustomTabsService"); return true; }
                if (out != null) { out.writeNoException(); out.writeInt(1); } return true;
            }
        };
        shadowOf(RuntimeEnvironment.getApplication()).setComponentNameAndServiceForBindService(s, yes);
    }
}
