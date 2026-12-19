package com.urbanliving.field.updater;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;
import static org.junit.Assume.assumeTrue;

import org.junit.Test;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.security.PublicKey;
import java.util.List;

/**
 * Runs the real updater code against a real published release. Skipped unless UPDATER_LIVE_BASE is set,
 * e.g. UPDATER_LIVE_BASE=https://m-sulezeen.zeenthecyber.online/download/staging/
 *
 * This exercises everything except the two Android-only steps (PackageManager archive inspection and the
 * PackageInstaller session), which need a device; the certificate is checked here with apksigner instead.
 */
public class LiveEndpointTest {
    private static String base() {
        String b = System.getenv("UPDATER_LIVE_BASE");
        assumeTrue("set UPDATER_LIVE_BASE to run", b != null && !b.isEmpty());
        return b;
    }

    @Test public void realManifestVerifiesDownloadsAndMatches() throws Exception {
        String base = base();
        byte[] manifest = Downloader.fetchSmall(base + "update.json", UpdateConfig.MAX_MANIFEST_BYTES);
        byte[] sig = Downloader.fetchSmall(base + "update.json.sig", UpdateConfig.MAX_SIGNATURE_BYTES);
        List<PublicKey> keys = UpdatePolicy.decodeKeys(UpdateConfig.PUBLIC_KEYS_HEX);

        assertTrue("real manifest must verify with the key baked into the app", UpdatePolicy.verifySignature(manifest, sig, keys));
        UpdatePolicy.Manifest m = UpdatePolicy.parseAndValidate(manifest, UpdateConfig.PACKAGE);
        System.out.println("manifest: version " + m.versionName + " code " + m.versionCode + " size " + m.size);

        // The attacks, against the REAL signed data:
        for (int i = 0; i < manifest.length; i += 7) {
            byte[] t = manifest.clone();
            t[i] ^= 0x20;
            assertFalse("tampered manifest accepted at byte " + i, UpdatePolicy.verifySignature(t, sig, keys));
        }
        byte[] badSig = sig.clone();
        badSig[badSig.length - 1] ^= 1;
        assertFalse("tampered signature accepted", UpdatePolicy.verifySignature(manifest, badSig, keys));

        // Rollback: an installed version equal to or newer than the manifest must never be offered an update.
        assertFalse(UpdatePolicy.isNewer(m, m.versionCode));
        assertFalse(UpdatePolicy.isNewer(m, m.versionCode + 1));
        assertTrue(UpdatePolicy.isNewer(m, m.versionCode - 1));

        // Download exactly as the app does, then check size, hash and (via apksigner) the signing certificate.
        File apk = File.createTempFile("live-update", ".apk");
        try {
            String sha = Downloader.downloadToFile(m.apkUrl, apk, m.size, null);
            assertEquals("downloaded bytes must hash to the signed value", m.sha256, sha);
            assertEquals(m.size, apk.length());

            String sdk = System.getenv("ANDROID_HOME");
            assertNotNull("ANDROID_HOME needed for the certificate check", sdk);
            Process p = new ProcessBuilder(sdk + "/build-tools/34.0.0/apksigner", "verify", "--print-certs", apk.getAbsolutePath()).redirectErrorStream(true).start();
            String out = new String(p.getInputStream().readAllBytes());
            assertEquals(out, 0, p.waitFor());
            assertTrue("APK must be signed by the pinned certificate\n" + out, out.contains("certificate SHA-256 digest: " + UpdateConfig.CERT_SHA256));
        } finally {
            //noinspection ResultOfMethodCallIgnored
            apk.delete();
        }
    }

    @Test public void downloaderRefusesWrongSizeAndLeavesNothingBehind() throws Exception {
        String base = base();
        UpdatePolicy.Manifest m = UpdatePolicy.parseAndValidate(Downloader.fetchSmall(base + "update.json", UpdateConfig.MAX_MANIFEST_BYTES), UpdateConfig.PACKAGE);
        File apk = File.createTempFile("live-update-wrong", ".apk");
        for (long wrong : new long[]{m.size - 1, m.size + 1, 1}) {
            try {
                Downloader.downloadToFile(m.apkUrl, apk, wrong, null);
                fail("accepted a download whose size disagrees with the manifest (" + wrong + ")");
            } catch (UpdatePolicy.Rejected expected) {
                assertFalse("partial file must be deleted", apk.exists() && apk.length() > 0);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        apk.delete();
    }

    @Test public void downloaderRefusesHostsAndPathsOutsideTheAllowList() throws Exception {
        File f = File.createTempFile("live-update-deny", ".bin");
        String[] denied = {
            "http://m-sulezeen.zeenthecyber.online/download/update.json",
            "https://app-sulezeen.zeenthecyber.online/download/update.json",
            "https://m-sulezeen.zeenthecyber.online/install",
            "https://m-sulezeen.zeenthecyber.online/download/../install",
            "https://m-sulezeen.zeenthecyber.online@evil.example/download/update.json",
        };
        for (String u : denied) {
            try {
                Downloader.fetchSmall(u, 1024);
                fail("fetched a disallowed url: " + u);
            } catch (UpdatePolicy.Rejected expected) { /* good */ }
        }
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    @Test public void missingFilesFailCleanlyWithoutRedirectFollowing() throws Exception {
        base();
        try {
            Downloader.fetchSmall("https://m-sulezeen.zeenthecyber.online/download/does-not-exist.json", 1024);
            fail("a 404 must not be treated as success");
        } catch (IOException expected) { /* good: http 404 */ }
    }
}
