package com.urbanliving.field.updater;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.util.Log;

/**
 * Receives the system installer's status for a session we committed. Not exported: only the system can
 * reach it, through the explicit PendingIntent created in UpdaterPlugin.
 */
public class InstallResultReceiver extends BroadcastReceiver {
    static final String ACTION = "com.urbanliving.field.updater.INSTALL_RESULT";
    private static final String TAG = "AppUpdater";

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION.equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null && targetsSystemInstaller(context, confirm)) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(confirm);
            } else {
                Log.w(TAG, "refused to open a confirmation screen that is not the system installer");
            }
            return;
        }
        // STATUS_SUCCESS normally restarts the app; anything else is logged for diagnosis only (no secrets).
        Log.i(TAG, "install status " + status + " " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    }

    /** Intent-redirection guard: only ever start an activity that belongs to a system app. */
    private static boolean targetsSystemInstaller(Context context, Intent confirm) {
        ResolveInfo ri = context.getPackageManager().resolveActivity(confirm, PackageManager.MATCH_DEFAULT_ONLY);
        if (ri == null || ri.activityInfo == null || ri.activityInfo.applicationInfo == null) return false;
        return (ri.activityInfo.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
    }
}
