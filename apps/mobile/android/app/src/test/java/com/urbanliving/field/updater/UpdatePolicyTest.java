package com.urbanliving.field.updater;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.BeforeClass;
import org.junit.Test;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/** Attack simulations against the update decision logic. Every "rejects" test is an attack that must not work. */
public class UpdatePolicyTest {
    private static KeyPair trusted, attacker, rotated;
    private static final String HASH = "a".repeat(64);
    private static final String URL = "https://m-sulezeen.zeenthecyber.online/download/releases/urban-living-field-0.5.0.apk";

    @BeforeClass
    public static void keys() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        trusted = g.generateKeyPair();
        attacker = g.generateKeyPair();
        rotated = g.generateKeyPair();
    }

    private static byte[] sign(byte[] data, KeyPair kp) throws Exception {
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initSign(kp.getPrivate());
        s.update(data);
        return s.sign();
    }

    /** A valid manifest with the given fields replaced (key, raw-JSON-value, key, raw-JSON-value...). A null value removes the field. */
    private static String m(String... overrides) {
        java.util.LinkedHashMap<String, String> f = new java.util.LinkedHashMap<>();
        f.put("schema", "1");
        f.put("package", "\"com.urbanliving.field\"");
        f.put("versionCode", "4");
        f.put("versionName", "\"0.5.0\"");
        f.put("apkUrl", "\"" + URL + "\"");
        f.put("sha256", "\"" + HASH + "\"");
        f.put("size", "3000000");
        f.put("minSupportedVersionCode", "1");
        f.put("notes", "\"Fixes\"");
        for (int i = 0; i < overrides.length; i += 2) {
            if (overrides[i + 1] == null) f.remove(overrides[i]); else f.put(overrides[i], overrides[i + 1]);
        }
        StringBuilder sb = new StringBuilder("{");
        for (java.util.Map.Entry<String, String> e : f.entrySet()) {
            if (sb.length() > 1) sb.append(',');
            sb.append('"').append(e.getKey()).append("\":").append(e.getValue());
        }
        return sb.append('}').toString();
    }

    private static UpdatePolicy.Manifest parse(String json) throws Exception {
        return UpdatePolicy.parseAndValidate(json.getBytes(StandardCharsets.UTF_8), "com.urbanliving.field");
    }

    private static void assertRejected(String json) throws Exception {
        try { parse(json); fail("should have been rejected: " + json); } catch (UpdatePolicy.Rejected expected) { /* good */ }
    }

    // ---- signature ----
    @Test public void acceptsManifestSignedByTrustedKey() throws Exception {
        byte[] data = m().getBytes(StandardCharsets.UTF_8);
        assertTrue(UpdatePolicy.verifySignature(data, sign(data, trusted), List.of(trusted.getPublic())));
    }

    @Test public void rejectsManifestSignedByAttackerKey() throws Exception {
        byte[] data = m().getBytes(StandardCharsets.UTF_8);
        assertFalse(UpdatePolicy.verifySignature(data, sign(data, attacker), List.of(trusted.getPublic())));
    }

    @Test public void rejectsAnySingleByteTamperingOfTheManifest() throws Exception {
        byte[] data = m().getBytes(StandardCharsets.UTF_8);
        byte[] sig = sign(data, trusted);
        for (int i = 0; i < data.length; i++) {
            byte[] t = data.clone();
            t[i] ^= 1;
            assertFalse("tamper at byte " + i + " was accepted", UpdatePolicy.verifySignature(t, sig, List.of(trusted.getPublic())));
        }
    }

    @Test public void rejectsTruncatedOrExtendedManifest() throws Exception {
        byte[] data = m().getBytes(StandardCharsets.UTF_8);
        byte[] sig = sign(data, trusted);
        assertFalse(UpdatePolicy.verifySignature(Arrays.copyOf(data, data.length - 1), sig, List.of(trusted.getPublic())));
        assertFalse(UpdatePolicy.verifySignature(Arrays.copyOf(data, data.length + 1), sig, List.of(trusted.getPublic())));
    }

    @Test public void rejectsEmptyGarbageAndNullSignatures() throws Exception {
        byte[] data = m().getBytes(StandardCharsets.UTF_8);
        List<PublicKey> keys = List.of(trusted.getPublic());
        assertFalse(UpdatePolicy.verifySignature(data, new byte[0], keys));
        assertFalse(UpdatePolicy.verifySignature(data, null, keys));
        assertFalse(UpdatePolicy.verifySignature(data, new byte[72], keys));
        assertFalse(UpdatePolicy.verifySignature(data, "not a signature".getBytes(StandardCharsets.UTF_8), keys));
        assertFalse(UpdatePolicy.verifySignature(null, sign(data, trusted), keys));
    }

    @Test public void rejectsSignatureReplayedOntoADifferentManifest() throws Exception {
        byte[] oldManifest = m().getBytes(StandardCharsets.UTF_8);
        byte[] sig = sign(oldManifest, trusted);
        byte[] evil = m("notes", "\"x\"").getBytes(StandardCharsets.UTF_8);
        assertFalse(UpdatePolicy.verifySignature(evil, sig, List.of(trusted.getPublic())));
    }

    @Test public void keyRotationAcceptsEitherTrustedKeyButNotOthers() throws Exception {
        byte[] data = m().getBytes(StandardCharsets.UTF_8);
        List<PublicKey> both = List.of(trusted.getPublic(), rotated.getPublic());
        assertTrue(UpdatePolicy.verifySignature(data, sign(data, rotated), both));
        assertTrue(UpdatePolicy.verifySignature(data, sign(data, trusted), both));
        assertFalse(UpdatePolicy.verifySignature(data, sign(data, attacker), both));
    }

    @Test public void embeddedProductionKeyDecodes() throws Exception {
        assertEquals(1, UpdatePolicy.decodeKeys(UpdateConfig.PUBLIC_KEYS_HEX).size());
    }

    // ---- URL allow-list ----
    @Test public void acceptsOnlyTheExactDownloadLocation() {
        assertTrue(UpdatePolicy.isAllowedUrl(URL, UpdateConfig.HOST, UpdateConfig.PATH_PREFIX, true));
    }

    @Test public void rejectsEveryUrlTrick() {
        String[] bad = {
            "http://m-sulezeen.zeenthecyber.online/download/a.apk",                          // downgrade to plain HTTP
            "https://evil.com/download/a.apk",                              // other host
            "https://m-sulezeen.zeenthecyber.online@evil.com/download/a.apk",                // user-info trick
            "https://evil.com@m-sulezeen.zeenthecyber.online/download/a.apk",                // user-info present
            "https://m-sulezeen.zeenthecyber.online.evil.com/download/a.apk",                // look-alike suffix
            "https://evilm-sulezeen.zeenthecyber.online/download/a.apk",                     // look-alike subdomain
            "https://zeenthecyber.online/download/a.apk",                           // parent domain
            "https://M.URBANLT.COM.evil.com/download/a.apk",
            "https://m-sulezeen.zeenthecyber.online:8443/download/a.apk",                    // other port
            "https://m-sulezeen.zeenthecyber.online:443/download/a.apk",                     // explicit port (keep it canonical)
            "https://m-sulezeen.zeenthecyber.online/other/a.apk",                            // outside the download path
            "https://m-sulezeen.zeenthecyber.online/download/../secret.apk",                 // traversal
            "https://m-sulezeen.zeenthecyber.online/download/%2e%2e/secret.apk",             // encoded traversal
            "https://m-sulezeen.zeenthecyber.online/download/..%2fsecret.apk",
            "https://m-sulezeen.zeenthecyber.online/download/%5c..%5csecret.apk",
            "https://m-sulezeen.zeenthecyber.online/download//a.apk",
            "https://m-sulezeen.zeenthecyber.online/download/a.apk?x=1",                     // query
            "https://m-sulezeen.zeenthecyber.online/download/a.apk#frag",                    // fragment
            "https://m-sulezeen.zeenthecyber.online/download/a.txt",                         // not an apk
            "https://m-sulezeen.zeenthecyber.online/download/a b.apk",                       // space
            "https://m-sulezeen.zeenthecyber.online/download/aé.apk",                   // non-ASCII
            "https://m-sulezeen.zeenthecyber.online/download/a\n.apk",                       // control char
            "https://m-sulezeen.zeenthecyber.online\\@evil.com/download/a.apk",              // backslash
            "javascript:alert(1)", "file:///data/data/x.apk", "ftp://m-sulezeen.zeenthecyber.online/download/a.apk", "", "   ",
            "https://m-sulezeen.zeenthecyber.online/download/" + "a".repeat(400) + ".apk",   // absurd length
        };
        for (String u : bad) assertFalse("must reject: " + u, UpdatePolicy.isAllowedUrl(u, UpdateConfig.HOST, UpdateConfig.PATH_PREFIX, true));
        assertFalse(UpdatePolicy.isAllowedUrl(null, UpdateConfig.HOST, UpdateConfig.PATH_PREFIX, true));
    }

    // ---- manifest validation ----
    @Test public void parsesAGoodManifest() throws Exception {
        UpdatePolicy.Manifest m = parse(m());
        assertEquals(4, m.versionCode);
        assertEquals("0.5.0", m.versionName);
        assertEquals(3000000L, m.size);
    }

    @Test public void rejectsWrongPackage() throws Exception {
        assertRejected(m("package", "\"com.evil.app\""));
    }

    @Test public void duplicateKeysAreRejectedBecauseTheyAreAmbiguous() throws Exception {
        assertRejected(m().replace("\"versionCode\":4", "\"versionCode\":4,\"versionCode\":99"));
    }

    @Test public void rejectsStructurallyBrokenInput() throws Exception {
        assertRejected("{}");
        assertRejected("not json");
        assertRejected("");
        assertRejected("[]");
        assertRejected("null");
    }

    @Test public void rejectsEachBadFieldForItsOwnReason() throws Exception {
        String[][] bad = {
            {"schema", "2"}, {"schema", "\"1\""}, {"schema", "1.5"},
            {"versionCode", "0"}, {"versionCode", "-5"}, {"versionCode", "\"9\""}, {"versionCode", "4.5"}, {"versionCode", "99999999999"},
            {"versionName", "\"<script>alert(1)</script>\""}, {"versionName", "\"" + "1".repeat(40) + "\""}, {"versionName", "\"\""}, {"versionName", "\"a b\""},
            {"sha256", "\"" + "A".repeat(64) + "\""}, {"sha256", "\"abc\""}, {"sha256", "\"" + "g".repeat(64) + "\""}, {"sha256", "\"" + "a".repeat(65) + "\""},
            {"size", "0"}, {"size", "-1"}, {"size", "999999999999"}, {"size", "\"3000000\""}, {"size", "3.5"},
            {"minSupportedVersionCode", "99"}, {"minSupportedVersionCode", "-1"},
            {"apkUrl", "\"https://evil.com/download/a.apk\""}, {"apkUrl", "\"http://m-sulezeen.zeenthecyber.online/download/a.apk\""}, {"apkUrl", "5"},
        };
        for (String[] kv : bad) {
            // sanity: the bad value must actually be the thing under test (the document is otherwise valid JSON)
            String json = m(kv[0], kv[1]);
            new org.json.JSONObject(json);
            assertRejected(json);
        }
    }

    @Test public void rejectsEachMissingRequiredField() throws Exception {
        for (String field : new String[]{"schema", "package", "versionCode", "versionName", "apkUrl", "sha256", "size", "minSupportedVersionCode"}) {
            String json = m(field, null);
            assertFalse(json.contains("\"" + field + "\":"));
            assertRejected(json);
        }
    }

    @Test public void ignoresUnknownExtraFields() throws Exception {
        parse(m("futureField", "\"whatever\""));
    }

    @Test public void sanitisesAndCapsNotes() throws Exception {
        assertEquals(500, parse(m("notes", "\"" + "x".repeat(2000) + "\"")).notes.length());
        assertEquals("oktext", parse(m("notes", "\"ok\\u0000\\u0007text\"")).notes);
        assertEquals("", parse(m("notes", null)).notes);
    }

    // ---- rollback / freeze ----
    @Test public void onlyOffersStrictlyNewerVersions() throws Exception {
        UpdatePolicy.Manifest m = parse(m());      // versionCode 4
        assertTrue(UpdatePolicy.isNewer(m, 3));
        assertFalse("same version", UpdatePolicy.isNewer(m, 4));
        assertFalse("rollback to an older release", UpdatePolicy.isNewer(m, 5));
        assertFalse(UpdatePolicy.isNewer(m, Integer.MAX_VALUE));
    }

    @Test public void mandatoryOnlyBelowMinimumSupported() throws Exception {
        UpdatePolicy.Manifest m = parse(m("minSupportedVersionCode", "3"));
        assertTrue(UpdatePolicy.isMandatory(m, 2));
        assertFalse(UpdatePolicy.isMandatory(m, 3));
    }

    @Test public void constantTimeCompareBehavesLikeEquals() {
        assertTrue(UpdatePolicy.constantTimeEquals(HASH, HASH));
        assertFalse(UpdatePolicy.constantTimeEquals(HASH, "b".repeat(64)));
        assertFalse(UpdatePolicy.constantTimeEquals(HASH, ""));
    }

    @Test public void hexDecoderRejectsGarbage() {
        for (String bad : new String[]{"abc", "zz", "0g"}) {
            try { UpdatePolicy.fromHex(bad); fail("accepted " + bad); } catch (IllegalArgumentException expected) { /* good */ }
        }
        assertEquals(Collections.emptyList().size(), 0);
    }
}
