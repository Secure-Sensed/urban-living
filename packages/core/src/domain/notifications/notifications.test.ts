import { describe, expect, it } from "vitest";
import { countUnread, resolveNotificationLink, timeAgo } from "./notifications.js";

describe("resolveNotificationLink", () => {
  it("lets a farmer open their own deposit and receipts", () => {
    expect(resolveNotificationLink("farmer", "/deposits/abc")).toBe("/deposits/abc");
    expect(resolveNotificationLink("farmer", "/receipts")).toBe("/receipts");
  });

  it("sends agents to their dashboard because they have no deposit detail screen", () => {
    expect(resolveNotificationLink("agent", "/deposits/abc")).toBe("/agent");
  });

  it("only lets operators follow operator links", () => {
    expect(resolveNotificationLink("operator", "/operator/deposits/abc")).toBe("/operator/deposits/abc");
    expect(resolveNotificationLink("operator", "/deposits/abc")).toBeNull();
  });

  it("never produces a link for roles without a matching screen, or for no link", () => {
    expect(resolveNotificationLink("admin", "/deposits/abc")).toBeNull();
    expect(resolveNotificationLink("merchant", "/receipts")).toBeNull();
    expect(resolveNotificationLink("farmer", null)).toBeNull();
  });

  it("rejects backslash and control-character tricks even under an allowed prefix", () => {
    expect(resolveNotificationLink("farmer", "/deposits/\\evil.com")).toBeNull();
    expect(resolveNotificationLink("farmer", "/deposits/a\u0000b")).toBeNull();
    expect(resolveNotificationLink("farmer", "/deposits/a\nb")).toBeNull();
  });

  it("does not follow links outside the app's own routes", () => {
    expect(resolveNotificationLink("farmer", "https://evil.example/deposits/x")).toBeNull();
    expect(resolveNotificationLink("farmer", "//evil.example")).toBeNull();
  });
});

describe("countUnread", () => {
  it("counts only rows without read_at", () => {
    expect(countUnread([{ read_at: null }, { read_at: "2026-01-01T00:00:00Z" }, { read_at: null }])).toBe(2);
    expect(countUnread([])).toBe(0);
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-10-31T12:00:00Z");
  it("formats seconds, minutes, hours and days", () => {
    expect(timeAgo("2026-10-31T11:59:40Z", now)).toBe("just now");
    expect(timeAgo("2026-10-31T11:55:00Z", now)).toBe("5 min ago");
    expect(timeAgo("2026-10-31T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-10-28T12:00:00Z", now)).toBe("3 d ago");
  });
  it("never shows a negative time for a timestamp slightly in the future", () => {
    expect(timeAgo("2026-10-31T12:00:30Z", now)).toBe("just now");
  });
});
