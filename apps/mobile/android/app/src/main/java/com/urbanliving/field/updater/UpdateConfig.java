package com.urbanliving.field.updater;

/**
 * Everything the updater trusts, in one place. A change here is a security change.
 *
 * Trust anchors baked into the app:
 *  - PUBLIC_KEYS_HEX: ECDSA P-256 public keys (X.509 SubjectPublicKeyInfo, hex) that may sign update manifests. This key is separate from the
 *    APK signing key, so a compromised web server (which can replace files but does not hold the private key)
 *    cannot push an update. Two slots allow rotation without stranding installed apps.
 *  - CERT_SHA256: fingerprint of the certificate the APK must be signed with.
 */
final class UpdateConfig {
    private UpdateConfig() {}

    static final String HOST = "m-sulezeen.zeenthecyber.online";
    static final String PATH_PREFIX = "/download/";
    static final String MANIFEST_URL = "https://" + HOST + PATH_PREFIX + "update.json";
    static final String SIGNATURE_URL = "https://" + HOST + PATH_PREFIX + "update.json.sig";
    static final String PACKAGE = "com.urbanliving.field";

    static final String CERT_SHA256 = "e3cc6ed666208b9b6ef121c0b3749c2a86195058a2b0db6204327dcd89b29f21";

    static final String[] PUBLIC_KEYS_HEX = {
        "3059301306072a8648ce3d020106082a8648ce3d030107034200047df9bcc006d9bf9cc8c405b66e57516cb05b0d88a0c3837a106140875506824dfd1e208f8699be737bb14d384a8f28bc5adc3c36855cb9d29d316721da1e4610",
    };

    static final int MAX_MANIFEST_BYTES = 16 * 1024;
    static final int MAX_SIGNATURE_BYTES = 256;
    static final long MAX_APK_BYTES = 100L * 1024 * 1024;
    static final int CONNECT_TIMEOUT_MS = 15_000;
    static final int READ_TIMEOUT_MS = 30_000;
}
