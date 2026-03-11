import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import { resolveUserStateDir, resolveUserConfigPath } from "./constants";

// ── 类型定义 ──

export interface SmallcrabConfig {
  deviceId?: string;
  setupCompletedAt?: string;
  cliPreference?: "installed" | "uninstalled";
  skillStore?: {
    registryUrl?: string;
  };
}

// 四种归属状态
export type OwnershipState =
  | "smallcrab"
  | "legacy-smallcrab"
  | "external-openclaw"
  | "fresh";

// ── 路径 ──

// SmallCrab 专属配置文件路径
export function resolveSmallcrabConfigPath(): string {
  return path.join(resolveUserStateDir(), "smallcrab.config.json");
}

// .device-id 文件路径（与官方 CLI 共用）
function resolveDeviceIdPath(): string {
  return path.join(resolveUserStateDir(), ".device-id");
}

// legacy skill-store.json 文件路径
function resolveSkillStoreConfigPath(): string {
  return path.join(resolveUserStateDir(), "skill-store.json");
}

// ── 读写 ──

// 读取 SmallCrab 专属配置，不存在或解析失败返回 null
export function readSmallcrabConfig(): SmallcrabConfig | null {
  try {
    const raw = fs.readFileSync(resolveSmallcrabConfigPath(), "utf-8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as SmallcrabConfig;
  } catch {
    return null;
  }
}

// 写入 SmallCrab 专属配置
export function writeSmallcrabConfig(config: SmallcrabConfig): void {
  const dir = resolveUserStateDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    resolveSmallcrabConfigPath(),
    JSON.stringify(config, null, 2) + "\n",
    "utf-8",
  );
}

// ── 归属检测 ──

// 老版 SmallCrab 独有文件：官方 CLI 不会创建 setup-baseline
function hasLegacySmallcrabMarker(): boolean {
  return fs.existsSync(
    path.join(resolveUserStateDir(), "openclaw-setup-baseline.json"),
  );
}

// 判定当前 ~/.openclaw/ 目录的归属状态
export function detectOwnership(): OwnershipState {
  const smallcrabConfig = readSmallcrabConfig();
  if (smallcrabConfig?.setupCompletedAt) return "smallcrab";

  // 老版 SmallCrab 没有 smallcrab.config.json，但会创建这些独有文件
  // （.device-id 和 wizard.lastRunAt 不可靠：官方 CLI 也会创建）
  if (hasLegacySmallcrabMarker()) return "legacy-smallcrab";

  const openclawJsonExists = fs.existsSync(resolveUserConfigPath());
  if (openclawJsonExists) return "external-openclaw";

  return "fresh";
}

// ── 迁移 ──

// 从 legacy 文件迁移到 smallcrab.config.json（老 SmallCrab 用户升级）
export function migrateFromLegacy(): SmallcrabConfig {
  // 读取 .device-id
  let deviceId: string | undefined;
  try {
    const raw = fs.readFileSync(resolveDeviceIdPath(), "utf-8").trim();
    if (raw) deviceId = raw;
  } catch {}

  // 读取 wizard.lastRunAt
  let setupCompletedAt: string | undefined;
  try {
    const raw = fs.readFileSync(resolveUserConfigPath(), "utf-8");
    const config = JSON.parse(raw);
    if (config?.wizard?.lastRunAt) {
      setupCompletedAt = config.wizard.lastRunAt;
    }
  } catch {}

  // 读取 skill-store.json
  let skillStore: SmallcrabConfig["skillStore"];
  const skillStorePath = resolveSkillStoreConfigPath();
  try {
    const raw = JSON.parse(fs.readFileSync(skillStorePath, "utf-8"));
    if (raw?.registryUrl) {
      skillStore = { registryUrl: raw.registryUrl };
    }
  } catch {}

  const config: SmallcrabConfig = { deviceId, setupCompletedAt, skillStore };
  writeSmallcrabConfig(config);
  return config;
}

// ── 便捷方法 ──

// 标记 Setup 完成（写入 setupCompletedAt 到 smallcrab.config.json）
export function markSetupComplete(): void {
  let config = readSmallcrabConfig();
  if (!config) {
    config = {};
  }
  config.setupCompletedAt = new Date().toISOString();
  writeSmallcrabConfig(config);
}

// 确保 deviceId 存在，直接读写 .device-id 文件（与官方 CLI 共用）
export function ensureDeviceId(): string {
  const deviceIdPath = resolveDeviceIdPath();
  try {
    const existing = fs.readFileSync(deviceIdPath, "utf-8").trim();
    if (existing) return existing;
  } catch {}

  // 文件不存在或为空，生成新 ID 并写入
  const deviceId = crypto.randomUUID();
  const dir = resolveUserStateDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(deviceIdPath, deviceId + "\n", "utf-8");
  return deviceId;
}
