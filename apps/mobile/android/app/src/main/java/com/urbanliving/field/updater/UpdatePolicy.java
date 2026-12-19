package com.urbanliving.field.updater;

import org.json.JSONException;
import org.json.JSONObject;

import java.net.URI;
import java.net.URISyntaxException;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * The decision logic for updates, kept free of Android classes so it is unit-tested on the JVM.
 * Everything that arrives from the network is untrusted until it passes through here.
 */
final class UpdatePolicy {
    private UpdatePolicy() {}

    static final class Rejected extends Exception {
        Rejected(String message) { super(message); }
    }

    static final class Manifest {
        final int versionCode;
        final String versionName;
        final String apkUrl;
        final String sha256;
        final long size;
        final int minSupportedVersionCode;
        final String notes;

        Manifest(int versionCode, String versionName, String apkUrl, String sha256, long size, int minSupportedVersionCode, String notes) {
            this.versionCode = versionCode;
            this.versionName = versionName;
            this.apkUrl = apkUrl;
            this.sha256 = sha256;
            this.size = size;
            this.minSupportedVersionCode = minSupportedVersionCode;
            this.notes = notes;
        }
    }

    private static final Pattern VERSION_NAME = Pattern.compile("^[0-9A-Za-z.+\\-]{1,32}$");
    private static final Pattern SHA256_HEX = Pattern.compile("^[0-9a-f]{64}$");
    private static final int MAX_NOTES = 500;

    static byte[] fromHex(String hex) {
        if (hex.length() % 2 != 0) throw new IllegalArgumentException("odd hex length");
        byte[] out = new byte[hex.length() / 2];
        for (int i = 0; i < out.length; i++) {
            int hi = Character.digit(hex.charAt(2 * i), 16);
            int lo = Character.digit(hex.charAt(2 * i + 1), 16);
            if (hi < 0 || lo < 0) throw new IllegalArgumentException("bad hex");
            out[i] = (byte) ((hi << 4) | lo);
        }
        return out;
    }

    static List<PublicKey> decodeKeys(String[] hexKeys) throws GeneralSecurityException {
        List<PublicKey> keys = new ArrayList<>();
        KeyFactory kf = KeyFactory.getInstance("EC");
        for (String hex : hexKeys) {
            keys.add(kf.generatePublic(new X509EncodedKeySpec(fromHex(hex))));
        }
        return keys;
    }

    /** True only if some trusted key produced this exact signature over exactly these bytes. */
    static boolean verifySignature(byte[] data, byte[] derSignature, List<PublicKey> trustedKeys) {
        if (data == null || derSignature == null || derSignature.length == 0) return false;
        for (PublicKey key : trustedKeys) {
            try {
                Signature s = Signature.getInstance("SHA256withECDSA");
                s.initVerify(key);
                s.update(data);
                if (s.verify(derSignature)) return true;
            } catch (GeneralSecurityException ignored) {
                // malformed signature for this key: treat as "not verified" and try the next key
            }
        }
        return false;
    }

    /**
     * Only https, only our host (exact match, no user-info tricks), default port, only under the download
     * path, no traversal, no query or fragment.
     */
    static boolean isAllowedUrl(String url, String host, String pathPrefix, boolean mustBeApk) {
        if (url == null || url.length() > 300) return false;
        for (int i = 0; i < url.length(); i++) {
            char c = url.charAt(i);
            if (c < 0x21 || c > 0x7e || c == '\\') return false; // control chars, spaces, non-ASCII, backslash
        }
        final URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException e) {
            return false;
        }
        if (!"https".equals(uri.getScheme())) return false;
        if (uri.getRawUserInfo() != null) return false;
        if (uri.getRawQuery() != null || uri.getRawFragment() != null) return false;
        if (uri.getHost() == null || !uri.getHost().equals(host)) return false;
        if (!host.equals(uri.getRawAuthority())) return false; // rejects explicit ports and odd authorities
        String path = uri.getRawPath();
        if (path == null || !path.startsWith(pathPrefix)) return false;
        String lower = path.toLowerCase();
        if (lower.contains("..") || lower.contains("%2e") || lower.contains("%2f") || lower.contains("%5c") || lower.contains("//")) return false;
        return !mustBeApk || path.endsWith(".apk");
    }

    /** Parse and strictly validate an already signature-verified manifest. */
    static Manifest parseAndValidate(byte[] json, String expectedPackage) throws Rejected {
        final JSONObject o;
        try {
            o = new JSONObject(new String(json, java.nio.charset.StandardCharsets.UTF_8));
        } catch (JSONException e) {
            throw new Rejected("manifest is not valid JSON");
        }
        try {
            if (intField(o, "schema") != 1) throw new Rejected("unsupported manifest schema");
            if (!expectedPackage.equals(o.getString("package"))) throw new Rejected("manifest is for a different app");

            int versionCode = intField(o, "versionCode");
            if (versionCode < 1) throw new Rejected("bad versionCode");
            int minSupported = intField(o, "minSupportedVersionCode");
            if (minSupported < 0 || minSupported > versionCode) throw new Rejected("bad minSupportedVersionCode");

            String versionName = o.getString("versionName");
            if (!VERSION_NAME.matcher(versionName).matches()) throw new Rejected("bad versionName");

            String apkUrl = o.getString("apkUrl");
            if (!isAllowedUrl(apkUrl, UpdateConfig.HOST, UpdateConfig.PATH_PREFIX, true)) throw new Rejected("apkUrl not allowed");

            String sha256 = o.getString("sha256");
            if (!SHA256_HEX.matcher(sha256).matches()) throw new Rejected("bad sha256");

            Object sizeObj = o.get("size");
            if (!(sizeObj instanceof Integer) && !(sizeObj instanceof Long)) throw new Rejected("bad size");
            long size = ((Number) sizeObj).longValue();
            if (size < 1 || size > UpdateConfig.MAX_APK_BYTES) throw new Rejected("size out of range");

            String notes = o.optString("notes", "");
            if (notes.length() > MAX_NOTES) notes = notes.substring(0, MAX_NOTES);
            notes = notes.replaceAll("[\\p{Cntrl}&&[^\\n]]", "");

            return new Manifest(versionCode, versionName, apkUrl, sha256, size, minSupported, notes);
        } catch (JSONException e) {
            throw new Rejected("manifest is missing or mistyped a field");
        }
    }

    private static int intField(JSONObject o, String name) throws JSONException, Rejected {
        Object v = o.get(name);
        if (!(v instanceof Integer)) throw new Rejected(name + " must be an integer");
        return (Integer) v;
    }

    /** Anti-rollback: only a strictly higher versionCode is ever offered. */
    static boolean isNewer(Manifest m, int installedVersionCode) {
        return m.versionCode > installedVersionCode;
    }

    static boolean isMandatory(Manifest m, int installedVersionCode) {
        return installedVersionCode < m.minSupportedVersionCode;
    }

    static boolean constantTimeEquals(String a, String b) {
        return MessageDigest.isEqual(a.getBytes(java.nio.charset.StandardCharsets.UTF_8), b.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }
}
