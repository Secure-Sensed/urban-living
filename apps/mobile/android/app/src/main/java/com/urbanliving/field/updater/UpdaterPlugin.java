package com.urbanliving.field.updater;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * In-app updater. All security decisions happen here in native code (not in the web layer):
 * signed manifest -> strict validation -> download with hash -> APK identity/certificate check ->
 * re-hash while streaming into the system PackageInstaller -> the system's own confirmation.
 */
@CapacitorPlugin(name = "AppUpdater")
public class UpdaterPlugin extends Plugin {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy = new AtomicBoolean(false);

    private static final class Checked {
        final UpdatePolicy.Manifest manifest;
        final int installedVersionCode;
        Checked(UpdatePolicy.Manifest m, int installed) { manifest = m; installedVersionCode = installed; }
        boolean isNewer() { return UpdatePolicy.isNewer(manifest, installedVersionCode); }
    }

    @PluginMethod
    public void check(PluginCall call) {
        io.execute(() -> {
            try {
                Checked c = fetchAndValidate();
                JSObject r = new JSObject();
                if (!c.isNewer()) {
                    r.put("status", "up_to_date");
                } else {
                    r.put("status", "available");
                    r.put("versionCode", c.manifest.versionCode);
                    r.put("versionName", c.manifest.versionName);
                    r.put("notes", c.manifest.notes);
                    r.put("sizeBytes", c.manifest.size);
                    r.put("mandatory", UpdatePolicy.isMandatory(c.manifest, c.installedVersionCode));
                }
                call.resolve(r);
            } catch (UpdatePolicy.Rejected e) {
                call.reject("rejected: " + e.getMessage());
            } catch (Exception e) {
                call.reject("check failed");
            }
        });
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        if (!busy.compareAndSet(false, true)) {
            call.reject("an update is already in progress");
            return;
        }
        io.execute(() -> {
            File apk = null;
            try {
                Checked c = fetchAndValidate(); // re-verify from scratch; never trust an earlier answer
                JSObject r = new JSObject();
                if (!c.isNewer()) {
                    r.put("status", "up_to_date");
                    call.resolve(r);
                    return;
                }
                Context ctx = getContext();
                if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
                    Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
                    settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(settings);
                    r.put("status", "needs_permission");
                    call.resolve(r);
                    return;
                }

                File dir = new File(ctx.getCacheDir(), "updates"); // app-private: other apps cannot write here
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) //noinspection ResultOfMethodCallIgnored
                    f.delete();
                apk = new File(dir, "update.apk");

                final long[] lastEmit = {0};
                String sha = Downloader.downloadToFile(c.manifest.apkUrl, apk, c.manifest.size, (done, total) -> {
                    long now = System.currentTimeMillis();
                    if (now - lastEmit[0] < 250 && done < total) return;
                    lastEmit[0] = now;
                    JSObject p = new JSObject();
                    p.put("done", done);
                    p.put("total", total);
                    notifyListeners("progress", p);
                });
                if (!UpdatePolicy.constantTimeEquals(sha, c.manifest.sha256)) throw new UpdatePolicy.Rejected("download hash does not match manifest");
                ApkVerifier.verify(ctx, apk, c.manifest);
                install(ctx, apk, c.manifest);

                r.put("status", "installing");
                call.resolve(r);
            } catch (UpdatePolicy.Rejected e) {
                deleteQuietly(apk);
                call.reject("rejected: " + e.getMessage());
            } catch (Exception e) {
                deleteQuietly(apk);
                call.reject("update failed");
            } finally {
                busy.set(false);
            }
        });
    }

    private Checked fetchAndValidate() throws Exception {
        byte[] manifestBytes = Downloader.fetchSmall(UpdateConfig.MANIFEST_URL, UpdateConfig.MAX_MANIFEST_BYTES);
        byte[] signature = Downloader.fetchSmall(UpdateConfig.SIGNATURE_URL, UpdateConfig.MAX_SIGNATURE_BYTES);
        List<PublicKey> keys = UpdatePolicy.decodeKeys(UpdateConfig.PUBLIC_KEYS_HEX);
        // Signature first: nothing in the manifest is even parsed unless it was signed by our key.
        if (!UpdatePolicy.verifySignature(manifestBytes, signature, keys)) throw new UpdatePolicy.Rejected("manifest signature invalid");
        UpdatePolicy.Manifest m = UpdatePolicy.parseAndValidate(manifestBytes, UpdateConfig.PACKAGE);
        PackageInfo self = getContext().getPackageManager().getPackageInfo(UpdateConfig.PACKAGE, 0);
        return new Checked(m, ApkVerifier.versionCode(self));
    }

    private void install(Context ctx, File apk, UpdatePolicy.Manifest m) throws Exception {
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(UpdateConfig.PACKAGE);
        params.setSize(m.size);
        if (Build.VERSION.SDK_INT >= 31) {
            // Lets Android 12+ install later updates without a tap when it permits it; otherwise it asks as usual.
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int sessionId = installer.createSession(params);
        PackageInstaller.Session session = installer.openSession(sessionId);
        boolean committed = false;
        try {
            // Hash the bytes again as they are streamed into the installer, so what is installed is provably
            // what was verified (closes any gap between "checked the file" and "installed the file").
            MessageDigest md = Downloader.sha256();
            try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("update", 0, m.size)) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) != -1) {
                    md.update(buf, 0, n);
                    out.write(buf, 0, n);
                }
                session.fsync(out);
            }
            if (!UpdatePolicy.constantTimeEquals(Downloader.toHex(md.digest()), m.sha256)) throw new UpdatePolicy.Rejected("file changed after verification");

            Intent callback = new Intent(ctx, InstallResultReceiver.class).setAction(InstallResultReceiver.ACTION).setPackage(ctx.getPackageName());
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0); // the system adds extras
            PendingIntent pending = PendingIntent.getBroadcast(ctx, sessionId, callback, piFlags);
            session.commit(pending.getIntentSender());
            committed = true;
        } finally {
            if (!committed) session.abandon();
            session.close();
        }
    }

    private static void deleteQuietly(File f) {
        //noinspection ResultOfMethodCallIgnored
        if (f != null) f.delete();
    }
}
