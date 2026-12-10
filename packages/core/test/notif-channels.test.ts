import { beforeEach, describe, expect, it } from "vitest";
import { ensureChannelsWith, ensurePermissionWith, resetChannelsForTest, type NotifApi } from "../src/notif-channels.ts";

function fake(os: string, granted = false, grantOnRequest = true) {
  const calls: string[] = [];
  const api: NotifApi = {
    os,
    setChannel: async (id) => { calls.push(`channel:${id}`); },
    getPermissions: async () => { calls.push("get"); return { granted }; },
    requestPermissions: async () => { calls.push("request"); return { granted: grantOnRequest }; },
  };
  return { api, calls };
}

describe("notification channels + permission (Android 13+ bug)", () => {
  beforeEach(() => resetChannelsForTest());

  it("creates channels BEFORE asking for permission on Android", async () => {
    const { api, calls } = fake("android");
    expect(await ensurePermissionWith(api)).toBe(true);
    expect(calls).toEqual(["channel:wp-reminders", "channel:ongoing", "get", "request"]);
  });

  it("does not ask again when already granted", async () => {
    const { api, calls } = fake("android", true);
    expect(await ensurePermissionWith(api)).toBe(true);
    expect(calls).not.toContain("request");
  });

  it("returns false when the user declines", async () => {
    const { api } = fake("android", false, false);
    expect(await ensurePermissionWith(api)).toBe(false);
  });

  it("creates channels only once and skips them on iOS", async () => {
    const a = fake("android");
    await ensureChannelsWith(a.api); await ensureChannelsWith(a.api);
    expect(a.calls.filter((c) => c.startsWith("channel:"))).toHaveLength(2);
    resetChannelsForTest();
    const i = fake("ios");
    await ensureChannelsWith(i.api);
    expect(i.calls).toEqual([]);
  });

  it("still asks for permission if channel creation throws", async () => {
    const { api, calls } = fake("android");
    api.setChannel = async () => { throw new Error("boom"); };
    expect(await ensurePermissionWith(api)).toBe(true);
    expect(calls).toContain("request");
  });
});
