package com.urbanliving.field.updater;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;

import java.io.File;

/**
 * Checks the downloaded APK against the signed manifest BEFORE the system installer ever sees it:
 * right package, the promised version, and signed by exactly our certificate. Android would also refuse an
 * update signed by a different key; this check just fails early and explains why.
 */
final class ApkVerifier {
    private ApkVerifier() {}

    @SuppressWarnings("deprecation")
    static void verify(Context ctx, File apk, UpdatePolicy.Manifest m) throws UpdatePolicy.Rejected {
        PackageManager pm = ctx.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo info = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (info == null) throw new UpdatePolicy.Rejected("not a valid APK");
        if (!UpdateConfig.PACKAGE.equals(info.packageName)) throw new UpdatePolicy.Rejected("APK is for a different app");
        if (versionCode(info) != m.versionCode) throw new UpdatePolicy.Rejected("APK version does not match manifest");

        Signature[] signers;
        if (Build.VERSION.SDK_INT >= 28) {
            if (info.signingInfo == null || info.signingInfo.hasMultipleSigners()) throw new UpdatePolicy.Rejected("unexpected signers");
            signers = info.signingInfo.getApkContentsSigners();
        } else {
            signers = info.signatures;
        }
        if (signers == null || signers.length != 1) throw new UpdatePolicy.Rejected("APK must have exactly one signer");
        String fingerprint = Downloader.toHex(Downloader.sha256().digest(signers[0].toByteArray()));
        if (!UpdatePolicy.constantTimeEquals(fingerprint, UpdateConfig.CERT_SHA256)) throw new UpdatePolicy.Rejected("APK is signed by an unexpected certificate");
    }

    @SuppressWarnings("deprecation")
    static int versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? (int) info.getLongVersionCode() : info.versionCode;
    }
}
