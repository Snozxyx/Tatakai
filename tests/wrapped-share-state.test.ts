import { expect, test } from "bun:test";
import { demoWrappedData } from "../src/components/wrapped/wrappedData";
import { wrappedPosterPath, wrappedPublishState, wrappedShareError } from "../src/components/wrapped/wrappedShareState";

test("library failures block publishing with retry, optional failures allow an honest partial recap", () => {
  expect(wrappedPublishState(demoWrappedData).ready).toBe(true);
  expect(wrappedPublishState({ ...demoWrappedData, manga: { ...demoWrappedData.manga, state: "error" } })).toMatchObject({ ready: false, canRetry: true });
  expect(wrappedPublishState({ ...demoWrappedData, taxonomy: { ...demoWrappedData.taxonomy, state: "error" } })).toMatchObject({ ready: true, canRetry: true });
  expect(wrappedPublishState({ ...demoWrappedData, community: { ...demoWrappedData.community!, state: "loading" } }).ready).toBe(false);
});

test("cleanup resolves only owned generated posters on the configured storage service", () => {
  const base = "https://db.example.com/storage/v1/object/public/user-media/";
  const snapshot = (path: string) => ({ posterUrl: base + path });
  expect(wrappedPosterPath(snapshot("owner/wrapped/2026/abc-123.png"), "owner", base)).toBe("owner/wrapped/2026/abc-123.png");
  for (const value of [snapshot("other/wrapped/2026/abc.png"), snapshot("owner/avatar/a.png"),
    snapshot("owner/wrapped/2026/../a.png"), snapshot("owner/wrapped/2026/%2e%2e%2fa.png"),
    snapshot("owner/wrapped/2026/a.png?token=private"), { posterUrl: "https://other.example/owner/wrapped/2026/a.png" }, null]) {
    expect(wrappedPosterPath(value, "owner", base)).toBeNull();
  }
});

test("sharing errors distinguish schema mismatches, sessions and connection failures", () => {
  expect(wrappedShareError({ code: "42703" })).toContain("server update");
  expect(wrappedShareError({ code: "42501" })).toContain("Sign in again");
  expect(wrappedShareError(new Error("offline"))).toContain("connection");
});
