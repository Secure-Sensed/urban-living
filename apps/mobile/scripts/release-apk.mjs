#!/usr/bin/env node
// Release gate for the Android app. Publishes an APK ONLY if every check passes:
//   identity (package, version, signing certificate), hardening (no debug, no backup, no cleartext, minimal
//   permissions, minimal exported components), anti-rollback, malware scan (ClamAV), then signs the update
//   manifest with the dedicated update key and publishes atomically.
//
//   node scripts/release-apk.mjs [--apk <file>] [--out <dir>] [--base-url <https://.../download/>] [--notes "<text>"]
//                                [--min-supported <versionCode>] [--dry-run]
//   node scripts/release-apk.mjs --scan-only <file>     (malware scan only)
//
// Defaults publish to ~/urban-living-downloads-sulezeen (served at https://m-sulezeen.zeenthecyber.online/download/).
// BRIDGE (kept until old phones have updated): apps older than 0.5.0 only trust https://m.urbanlt.com/download/, so the 0.5.0 release is also published there once
//   (--out ~/urban-living-downloads --base-url https://m.urbanlt.com/download/). Remove the legacy entry when that bridge is closed.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.join(here, "..");
const home = os.homedir();
const sdk = process.env.ANDROID_HOME || path.join(home, "android-sdk");
const buildTools = path.join(sdk, "build-tools", "34.0.0");
const keyPem = process.env.UPDATE_SIGNING_KEY || path.join(home, ".keystores", "update-signing-ec.pem");
const configJava = path.join(mobileDir, "android/app/src/main/java/com/urbanliving/field/updater/UpdateConfig.java");

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const flag = (name) => args.includes(name);

let failures = 0;
const log = (s) => console.log(s);
const pass = (s) => log(`  ok    ${s}`);
const fail = (s) => { failures++; log(`  FAIL  ${s}`); };
function die(s) { console.error(`\nRELEASE BLOCKED: ${s}`); process.exit(1); }
const sha256File = (f) => createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const run = (cmd, a, o = {}) => spawnSync(cmd, a, { encoding: "utf8", ...o });

// ---------- malware scan ----------
function scan(file) {
  const v = run("clamscan", ["--version"]);
  if (v.status !== 0) die("ClamAV (clamscan) is not available, so the file cannot be scanned");
  const r = run("clamscan", ["--no-summary", "--infected", "--max-filesize=200M", "--max-scansize=500M", file]);
  const version = v.stdout.trim();
  if (r.status === 0) { pass(`malware scan clean (${version})`); return true; }
  if (r.status === 1) { fail(`MALWARE DETECTED: ${r.stdout.trim()}`); return false; }
  fail(`malware scan could not complete (exit ${r.status}): ${(r.stderr || r.stdout).trim().slice(0, 200)}`);
  return false;
}

if (flag("--scan-only")) {
  const f = opt("--scan-only");
  if (!f || !fs.existsSync(f)) die("--scan-only needs an existing file");
  log(`Scanning ${f}`);
  process.exit(scan(f) ? 0 : 1);
}

// ---------- inputs ----------
const apk = path.resolve(opt("--apk", path.join(mobileDir, "android/app/build/outputs/apk/release/app-release.apk")));
const out = path.resolve(opt("--out", path.join(home, "urban-living-downloads-sulezeen")));
const ALLOWED_BASES = ["https://m-sulezeen.zeenthecyber.online/download/", "https://m.urbanlt.com/download/"];
const baseUrl = opt("--base-url", ALLOWED_BASES[0]);
const notes = opt("--notes", "");
const dryRun = flag("--dry-run");
if (!ALLOWED_BASES.some((b) => baseUrl.startsWith(b)) || !baseUrl.endsWith("/")) die(`--base-url must start with one of ${ALLOWED_BASES.join(" or ")} and end with /`);
if (!fs.existsSync(apk)) die(`APK not found: ${apk}`);
if (!fs.existsSync(keyPem)) die(`update signing key not found: ${keyPem}`);
if (notes.length > 500) die("notes must be 500 characters or fewer");

const config = fs.readFileSync(configJava, "utf8");
const expectedCert = config.match(/CERT_SHA256 = "([0-9a-f]{64})"/)?.[1];
const embeddedKeys = [...config.matchAll(/PUBLIC_KEYS_HEX = \{([^}]*)\}/gs)][0]?.[1].match(/"([0-9a-f]+)"/g)?.map((s) => s.replace(/"/g, "")) ?? [];
if (!expectedCert || embeddedKeys.length === 0) die("could not read trust anchors from UpdateConfig.java");

log(`Release check for ${apk}`);

// ---------- identity ----------
const badging = run(path.join(buildTools, "aapt2"), ["dump", "badging", apk]);
if (badging.status !== 0) die("aapt2 could not read the APK");
const pkg = badging.stdout.match(/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m);
if (!pkg) die("could not read package info");
const [, pkgName, versionCodeStr, versionName] = pkg;
const versionCode = Number(versionCodeStr);
pkgName === "com.urbanliving.field" ? pass(`package ${pkgName}`) : fail(`unexpected package ${pkgName}`);
/^[0-9A-Za-z.+-]{1,32}$/.test(versionName) ? pass(`version ${versionName} (code ${versionCode})`) : fail(`unsafe versionName ${versionName}`);

const sig = run(path.join(buildTools, "apksigner"), ["verify", "--verbose", "--print-certs", apk]);
if (sig.status !== 0) fail(`apksigner rejected the APK: ${sig.stderr.trim().slice(0, 200)}`);
else {
  const signers = [...sig.stdout.matchAll(/Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})/g)].map((m) => m[1]);
  signers.length === 1 ? pass("exactly one signer") : fail(`expected one signer, found ${signers.length}`);
  signers[0] === expectedCert ? pass("signed by the expected release certificate") : fail(`signed by an UNEXPECTED certificate ${signers[0]}`);
  /Verified using v2 scheme \(APK Signature Scheme v2\): true|Verified using v3 scheme[^:]*: true/.test(sig.stdout) ? pass("modern (v2/v3) signature scheme") : fail("APK lacks a v2/v3 signature");
}

// ---------- hardening: read the compiled manifest ----------
const tree = run(path.join(buildTools, "aapt2"), ["dump", "xmltree", "--file", "AndroidManifest.xml", apk]);
if (tree.status !== 0) die("could not read the compiled manifest");
const text = tree.stdout;
/android:debuggable\(0x[0-9a-f]+\)=true/.test(text) ? fail("APK is DEBUGGABLE") : pass("not debuggable");
/android:allowBackup\(0x[0-9a-f]+\)=false/.test(text) ? pass("backups disabled") : fail("allowBackup is not explicitly false");
/android:usesCleartextTraffic\(0x[0-9a-f]+\)=false/.test(text) ? pass("cleartext HTTP disabled") : fail("usesCleartextTraffic is not explicitly false");
/android:networkSecurityConfig\(/.test(text) ? pass("network security config present") : fail("no network security config");

const allowedPermissions = new Set([
  "android.permission.INTERNET", "android.permission.REQUEST_INSTALL_PACKAGES", "com.urbanliving.field.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
  // onboarding capture (runtime prompts, only when the agent taps a capture button)
  "android.permission.CAMERA", "android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION",
]);
const permissions = [...badging.stdout.matchAll(/^uses-permission: name='([^']+)'/gm)].map((m) => m[1]);
const extra = permissions.filter((p) => !allowedPermissions.has(p));
extra.length === 0 ? pass(`permissions limited to: ${permissions.join(", ")}`) : fail(`unexpected permissions requested: ${extra.join(", ")}`);

// exported components: walk the xmltree and collect components whose android:exported is true
const exported = [];
let current = null;
for (const line of text.split("\n")) {
  const el = line.match(/^\s*E: (activity|activity-alias|service|receiver|provider)\b/);
  if (el) { current = { kind: el[1], name: "?", exported: false, permission: null }; exported.push(current); continue; }
  if (!current) continue;
  const n = line.match(/android:name\(0x[0-9a-f]+\)="([^"]+)"/);
  if (n && current.name === "?") current.name = n[1];
  if (/android:exported\(0x[0-9a-f]+\)=true/.test(line)) current.exported = true;
  const perm = line.match(/android:permission\(0x[0-9a-f]+\)="([^"]+)"/);
  if (perm) current.permission = perm[1];
}
// Exported components are reachable by other apps. Allowed: our launcher, and AndroidX's profile-install receiver,
// which is only safe because it demands the system DUMP permission (held by the shell/system, not by apps).
const exportedList = exported.filter((c) => c.exported);
const isAllowed = (c) =>
  (c.kind === "activity" && c.name === "com.urbanliving.field.MainActivity") ||
  (c.kind === "receiver" && c.name === "androidx.profileinstaller.ProfileInstallReceiver" && c.permission === "android.permission.DUMP");
const unexpected = exportedList.filter((c) => !isAllowed(c)).map((c) => `${c.kind}:${c.name}${c.permission ? ` [${c.permission}]` : " [unprotected]"}`);
const sawLauncher = exportedList.some((c) => c.name === "com.urbanliving.field.MainActivity");
if (!sawLauncher) fail("manifest parser did not find the launcher activity (parser is broken, refusing to trust this check)");
unexpected.length === 0 && sawLauncher ? pass(`exported components all expected: ${exportedList.map((c) => c.name.split(".").pop()).join(", ")}`) : unexpected.length && fail(`unexpected exported components: ${unexpected.join(", ")}`);

// ---------- trust-anchor consistency ----------
const pubHex = run("openssl", ["ec", "-in", keyPem, "-pubout", "-outform", "DER"], { encoding: "buffer" });
if (pubHex.status !== 0) die("openssl could not read the update signing key");
embeddedKeys.includes(pubHex.stdout.toString("hex")) ? pass("update signing key matches the public key embedded in the app") : fail("update signing key does NOT match any public key embedded in the app");

// ---------- anti-rollback against what is already published ----------
const manifestPath = path.join(out, "update.json");
if (fs.existsSync(manifestPath)) {
  try {
    const prev = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    versionCode > prev.versionCode ? pass(`versionCode ${versionCode} is higher than the published ${prev.versionCode}`) : fail(`versionCode ${versionCode} is not higher than the published ${prev.versionCode} (rollback/duplicate)`);
  } catch { fail("existing update.json is unreadable; refusing to overwrite it blindly"); }
} else pass("no earlier release in this location");

// ---------- malware scan ----------
scan(apk);

if (failures > 0) die(`${failures} check(s) failed. Nothing was published.`);

// ---------- build, sign, verify, publish ----------
const size = fs.statSync(apk).size;
const sha256 = sha256File(apk);
const apkName = `urban-living-field-${versionName}.apk`;
const manifest = {
  schema: 1, package: pkgName, versionCode, versionName,
  apkUrl: `${baseUrl}releases/${apkName}`, sha256, size,
  minSupportedVersionCode: Number(opt("--min-supported", "0")),
  notes, issuedAt: new Date().toISOString(),
};
if (manifest.minSupportedVersionCode > versionCode || manifest.minSupportedVersionCode < 0 || !Number.isInteger(manifest.minSupportedVersionCode)) die("--min-supported must be between 0 and this versionCode");
const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + "\n");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "release-"));
try {
  const mf = path.join(tmp, "update.json");
  const sg = path.join(tmp, "update.json.sig");
  fs.writeFileSync(mf, manifestBytes);
  const signed = run("openssl", ["dgst", "-sha256", "-sign", keyPem, "-out", sg, mf]);
  if (signed.status !== 0) die("signing failed");
  const pubPem = path.join(tmp, "pub.pem");
  fs.writeFileSync(pubPem, execFileSync("openssl", ["ec", "-in", keyPem, "-pubout"]));
  const verified = run("openssl", ["dgst", "-sha256", "-verify", pubPem, "-signature", sg, mf]);
  if (verified.status !== 0) die("the fresh signature did not verify against the public key");
  pass("manifest signed and the signature verified against the embedded public key");

  if (dryRun) { log(`\nDRY RUN OK. Would publish ${apkName} (${size} bytes, sha256 ${sha256.slice(0, 16)}...) to ${out}`); process.exit(0); }

  fs.mkdirSync(path.join(out, "releases"), { recursive: true });
  const target = path.join(out, "releases", apkName);
  if (fs.existsSync(target) && sha256File(target) !== sha256) die(`${apkName} already published with different contents; releases are immutable. Bump the version.`);
  fs.copyFileSync(apk, target + ".part"); fs.renameSync(target + ".part", target);
  fs.copyFileSync(apk, path.join(out, "urban-living-field.apk.part")); fs.renameSync(path.join(out, "urban-living-field.apk.part"), path.join(out, "urban-living-field.apk"));
  fs.writeFileSync(path.join(out, "urban-living-field.apk.sha256"), `${sha256}  urban-living-field.apk\n`);
  // signature first, then manifest: a client that catches the gap sees a mismatch, fails verification, and retries later
  fs.copyFileSync(sg, path.join(out, "update.json.sig.part")); fs.renameSync(path.join(out, "update.json.sig.part"), path.join(out, "update.json.sig"));
  fs.copyFileSync(mf, path.join(out, "update.json.part")); fs.renameSync(path.join(out, "update.json.part"), path.join(out, "update.json"));
  for (const f of fs.readdirSync(out)) if (fs.statSync(path.join(out, f)).isFile()) fs.chmodSync(path.join(out, f), 0o644);
  for (const f of fs.readdirSync(path.join(out, "releases"))) fs.chmodSync(path.join(out, "releases", f), 0o644);
  fs.appendFileSync(path.join(out, "RELEASE-LOG.txt"), `${manifest.issuedAt}  ${versionName} (code ${versionCode})  sha256 ${sha256}  clamav ${run("clamscan", ["--version"]).stdout.trim()}\n`);
  log(`\nPUBLISHED ${apkName} (${size} bytes)\n  sha256 ${sha256}\n  manifest ${baseUrl}update.json`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
