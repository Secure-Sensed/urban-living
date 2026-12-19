import { describe, expect, it } from "vitest";
import { formatBytes, nextUpdateState, progressPercent, shouldCheckForUpdate, type UpdateState } from "./updateFlow.js";

const available = (mandatory = false): UpdateState => ({ kind: "available", versionName: "0.4.1", notes: "n", sizeBytes: 3_000_000, mandatory });

describe("nextUpdateState", () => {
  it("moves through the happy path", () => {
    let s: UpdateState = { kind: "idle" };
    s = nextUpdateState(s, { type: "check_started" });
    expect(s.kind).toBe("checking");
    s = nextUpdateState(s, { type: "check_done_available", versionName: "0.4.1", notes: "n", sizeBytes: 3_000_000, mandatory: false });
    expect(s.kind).toBe("available");
    s = nextUpdateState(s, { type: "install_started" });
    expect(s.kind).toBe("downloading");
    s = nextUpdateState(s, { type: "progress", done: 50, total: 100 });
    expect(s).toMatchObject({ kind: "downloading", done: 50, total: 100 });
    s = nextUpdateState(s, { type: "installing" });
    expect(s.kind).toBe("installing");
  });

  it("does not let a background re-check disturb a download or install in progress", () => {
    const downloading = nextUpdateState(nextUpdateState(available(), { type: "install_started" }), { type: "progress", done: 5, total: 10 });
    expect(nextUpdateState(downloading, { type: "check_started" })).toBe(downloading);
    expect(nextUpdateState(downloading, { type: "check_done_current" })).toBe(downloading);
    expect(nextUpdateState(downloading, { type: "check_done_available", versionName: "9", notes: "", sizeBytes: 1, mandatory: false })).toBe(downloading);
  });

  it("ignores progress and install events that arrive in the wrong state", () => {
    const idle: UpdateState = { kind: "idle" };
    expect(nextUpdateState(idle, { type: "progress", done: 1, total: 2 })).toBe(idle);
    expect(nextUpdateState(idle, { type: "installing" })).toBe(idle);
    expect(nextUpdateState(idle, { type: "install_started" })).toBe(idle);
  });

  it("a failed background check stays silent", () => {
    expect(nextUpdateState({ kind: "checking" }, { type: "check_failed" })).toEqual({ kind: "idle" });
  });

  it("explains a verification rejection without offering a blind retry, and a network failure with a retry", () => {
    const base = nextUpdateState(available(), { type: "install_started" });
    const rejected = nextUpdateState(base, { type: "install_failed", rejected: true });
    expect(rejected).toMatchObject({ kind: "error", retryable: false });
    expect((rejected as { message: string }).message).toMatch(/could not be verified/);
    const network = nextUpdateState(base, { type: "install_failed", rejected: false });
    expect(network).toMatchObject({ kind: "error", retryable: true });
  });

  it("a mandatory update cannot be dismissed, an optional one can", () => {
    expect(nextUpdateState(available(true), { type: "dismissed" }).kind).toBe("available");
    expect(nextUpdateState(available(false), { type: "dismissed" }).kind).toBe("idle");
  });

  it("keeps the mandatory flag through a failure so the blocking screen stays up", () => {
    const base = nextUpdateState(available(true), { type: "install_started" });
    expect(nextUpdateState(base, { type: "install_failed", rejected: false })).toMatchObject({ kind: "error", mandatory: true });
  });
});

describe("shouldCheckForUpdate", () => {
  const H = 60 * 60 * 1000;
  it("checks on first run, after the interval, and when the clock went backwards", () => {
    expect(shouldCheckForUpdate(null, 1000)).toBe(true);
    expect(shouldCheckForUpdate(0, 7 * H)).toBe(true);
    expect(shouldCheckForUpdate(5000, 1000)).toBe(true);
  });
  it("does not check again within the interval", () => {
    expect(shouldCheckForUpdate(0, 5 * H)).toBe(false);
  });
});

describe("formatting", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("1 KB");
    expect(formatBytes(3_100_000)).toBe("3.0 MB");
    expect(formatBytes(-1)).toBe("");
    expect(formatBytes(NaN)).toBe("");
  });
  it("clamps progress to 0..100 and survives a zero total", () => {
    expect(progressPercent(50, 100)).toBe(50);
    expect(progressPercent(500, 100)).toBe(100);
    expect(progressPercent(-5, 100)).toBe(0);
    expect(progressPercent(5, 0)).toBe(0);
  });
});
