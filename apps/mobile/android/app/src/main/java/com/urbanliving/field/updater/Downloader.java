package com.urbanliving.field.updater;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

import javax.net.ssl.HttpsURLConnection;

/** HTTPS-only fetches from the one allowed host. No redirects, hard size caps, default TLS validation. */
final class Downloader {
    private Downloader() {}

    interface Progress { void onProgress(long done, long total); }

    private static HttpsURLConnection open(String url) throws IOException, UpdatePolicy.Rejected {
        if (!UpdatePolicy.isAllowedUrl(url, UpdateConfig.HOST, UpdateConfig.PATH_PREFIX, false)) {
            throw new UpdatePolicy.Rejected("url not allowed");
        }
        HttpsURLConnection c = (HttpsURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(false); // a redirect could point anywhere; the server has no reason to redirect
        c.setConnectTimeout(UpdateConfig.CONNECT_TIMEOUT_MS);
        c.setReadTimeout(UpdateConfig.READ_TIMEOUT_MS);
        c.setUseCaches(false);
        c.setRequestProperty("Accept-Encoding", "identity"); // keeps Content-Length equal to the real byte count
        c.setRequestProperty("Cache-Control", "no-cache");
        return c;
    }

    static byte[] fetchSmall(String url, int maxBytes) throws IOException, UpdatePolicy.Rejected {
        HttpsURLConnection c = open(url);
        try {
            if (c.getResponseCode() != 200) throw new IOException("http " + c.getResponseCode());
            int declared = c.getContentLength();
            if (declared > maxBytes) throw new UpdatePolicy.Rejected("response too large");
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (out.size() + n > maxBytes) throw new UpdatePolicy.Rejected("response too large");
                    out.write(buf, 0, n);
                }
                return out.toByteArray();
            }
        } finally {
            c.disconnect();
        }
    }

    /** Downloads to dest (an app-private file) and returns the SHA-256 (lowercase hex) of exactly what was written. */
    static String downloadToFile(String url, File dest, long expectedSize, Progress progress) throws IOException, UpdatePolicy.Rejected {
        HttpsURLConnection c = open(url);
        try {
            if (c.getResponseCode() != 200) throw new IOException("http " + c.getResponseCode());
            long declared = c.getContentLength();
            if (declared != -1 && declared != expectedSize) throw new UpdatePolicy.Rejected("size does not match manifest");
            MessageDigest md = sha256();
            long total = 0;
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(dest)) {
                byte[] buf = new byte[16 * 1024];
                int n;
                while ((n = in.read(buf)) != -1) {
                    total += n;
                    if (total > expectedSize) throw new UpdatePolicy.Rejected("download larger than manifest says");
                    md.update(buf, 0, n);
                    out.write(buf, 0, n);
                    if (progress != null) progress.onProgress(total, expectedSize);
                }
            }
            if (total != expectedSize) throw new UpdatePolicy.Rejected("download shorter than manifest says");
            return toHex(md.digest());
        } catch (IOException | UpdatePolicy.Rejected | RuntimeException e) {
            //noinspection ResultOfMethodCallIgnored
            dest.delete();
            throw e;
        } finally {
            c.disconnect();
        }
    }

    static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}
