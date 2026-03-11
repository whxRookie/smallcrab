// 配置归属四态判定集成测试
import { test, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

vi.mock("electron", () => ({
  app: { getVersion: () => "2026.3.10" },
}));

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ownership-test-"));
  vi.stubEnv("OPENCLAW_STATE_DIR", tmpDir);
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

test("全新安装：无文件 → fresh", async () => {
  const { detectOwnership } = await import("./smallcrab-config");
  expect(detectOwnership()).toBe("fresh");
});

test("正常启动：smallcrab.config.json 完整 → smallcrab", async () => {
  const { writeSmallcrabConfig, detectOwnership } = await import("./smallcrab-config");
  writeSmallcrabConfig({ deviceId: "x", setupCompletedAt: "2026-03-10T00:00:00.000Z" });
  expect(detectOwnership()).toBe("smallcrab");
});

test("老用户升级：有 openclaw-setup-baseline 无 smallcrab.config.json → legacy-smallcrab", async () => {
  const { detectOwnership } = await import("./smallcrab-config");
  fs.writeFileSync(path.join(tmpDir, ".device-id"), "uuid-123");
  fs.writeFileSync(path.join(tmpDir, "openclaw-setup-baseline.json"), "{}");
  expect(detectOwnership()).toBe("legacy-smallcrab");
});

test("外部 OpenClaw：有 openclaw.json 无归属 → external-openclaw", async () => {
  const { detectOwnership } = await import("./smallcrab-config");
  fs.writeFileSync(path.join(tmpDir, "openclaw.json"), "{}");
  expect(detectOwnership()).toBe("external-openclaw");
});

test("迁移后 .device-id 的 deviceId 被保留", async () => {
  const { migrateFromLegacy, readSmallcrabConfig } = await import("./smallcrab-config");
  fs.writeFileSync(path.join(tmpDir, ".device-id"), "preserved-id");
  fs.writeFileSync(path.join(tmpDir, "openclaw.json"), JSON.stringify({
    wizard: { lastRunAt: "2026-01-01T00:00:00.000Z" },
  }));
  migrateFromLegacy();
  expect(readSmallcrabConfig()?.deviceId).toBe("preserved-id");
  expect(readSmallcrabConfig()?.setupCompletedAt).toBe("2026-01-01T00:00:00.000Z");
});

test("markSetupComplete 创建完整的 smallcrab.config.json", async () => {
  const { markSetupComplete, detectOwnership } = await import("./smallcrab-config");
  markSetupComplete();
  expect(detectOwnership()).toBe("smallcrab");
});

test("迁移保留 skill-store.json 的 registryUrl", async () => {
  const { migrateFromLegacy, readSmallcrabConfig } = await import("./smallcrab-config");
  fs.writeFileSync(path.join(tmpDir, ".device-id"), "id-1");
  fs.writeFileSync(path.join(tmpDir, "openclaw.json"), "{}");
  fs.writeFileSync(path.join(tmpDir, "skill-store.json"), JSON.stringify({
    registryUrl: "https://my-registry.com",
  }));
  migrateFromLegacy();
  expect(readSmallcrabConfig()?.skillStore?.registryUrl).toBe("https://my-registry.com");
});

test("ensureDeviceId 无配置时自动创建", async () => {
  const { ensureDeviceId } = await import("./smallcrab-config");
  const id = ensureDeviceId();
  expect(id).toBeTruthy();
  expect(fs.readFileSync(path.join(tmpDir, ".device-id"), "utf-8").trim()).toBe(id);
});

test("ensureDeviceId 已有配置时返回现有 ID", async () => {
  fs.writeFileSync(path.join(tmpDir, ".device-id"), "existing-id");
  const { ensureDeviceId } = await import("./smallcrab-config");
  expect(ensureDeviceId()).toBe("existing-id");
});
