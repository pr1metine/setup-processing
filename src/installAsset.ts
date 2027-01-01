import { execFile } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import * as core from "@actions/core";
import * as tc from "@actions/tool-cache";
import { PackageKind } from "./types";

const execFileAsync = promisify(execFile);

/**
 * Installs a downloaded asset (archive or native installer) and adds it to
 * the GitHub Runner's PATH.
 *
 * @param downloadPath Path to extracted archive directory or installer file
 * @param tag Revision number of Processing as SemVer
 * @param kind Kind of downloaded asset
 * @returns Path of Processing install directory
 */
async function installAsset(
  downloadPath: string,
  tag: string,
  kind: PackageKind = "archive"
): Promise<string> {
  switch (kind) {
    case "snap":
      return installSnap(downloadPath);
    case "deb":
      return installDeb(downloadPath);
    case "dmg":
      return installDmg(downloadPath);
    case "msi":
      return installMsi(downloadPath);
    case "archive":
      return installArchive(downloadPath, tag);
    default:
      throw new Error(`Unsupported package kind: ${kind}`);
  }
}

async function installArchive(
  extractedDir: string,
  tag: string
): Promise<string> {
  let childEntries = await fs.promises.opendir(extractedDir);
  let next = childEntries.readSync();

  if (next === null || next.isFile() || next.name === undefined) {
    throw new Error(
      `Unexpected folder structure of extraced Processing archive. Please open an issue`
    );
  }
  let subFolder = core.toPlatformPath(`${extractedDir}/${next.name}`);
  childEntries.close();
  let cachedPath = await tc.cacheDir(subFolder, "processing", tag);
  core.addPath(cachedPath);

  return cachedPath;
}

async function installSnap(snapPath: string): Promise<string> {
  core.info(`Installing Processing snap package: ${snapPath}`);
  await execFileAsync("sudo", [
    "snap",
    "install",
    "--classic",
    "--dangerous",
    snapPath,
  ]);
  const installDir = "/snap/bin";
  core.addPath(installDir);
  return installDir;
}

async function installDeb(debPath: string): Promise<string> {
  const resolved = path.resolve(debPath);
  core.info(`Installing Processing deb package: ${resolved}`);
  await execFileAsync("sudo", ["apt-get", "install", "-y", resolved]);
  const installDir = "/usr/bin";
  core.addPath(installDir);
  return installDir;
}

async function installDmg(dmgPath: string): Promise<string> {
  core.info(`Installing Processing dmg package: ${dmgPath}`);
  const mountDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "processing-dmg-")
  );
  let mounted = false;
  try {
    await execFileAsync("hdiutil", [
      "attach",
      dmgPath,
      "-nobrowse",
      "-mountpoint",
      mountDir,
    ]);
    mounted = true;

    const entries = await fs.promises.readdir(mountDir);
    const appName = entries.find((entry) => entry.endsWith(".app"));
    if (appName === undefined) {
      throw new Error(
        `No .app bundle found inside mounted DMG: ${JSON.stringify(entries)}`
      );
    }

    const sourceApp = path.join(mountDir, appName);
    const destApp = path.join("/Applications", appName);
    await fs.promises.cp(sourceApp, destApp, {
      recursive: true,
      verbatimSymlinks: true,
    });
    core.addPath(path.join(destApp, "Contents", "MacOS"));
    return destApp;
  } finally {
    if (mounted) {
      await execFileAsync("hdiutil", ["detach", mountDir, "-quiet"]).catch(
        (err) => core.warning(`Failed to detach DMG ${mountDir}: ${err}`)
      );
    }
    await fs.promises
      .rm(mountDir, { recursive: true, force: true })
      .catch(() => undefined);
  }
}

async function installMsi(msiPath: string): Promise<string> {
  const resolved = path.resolve(msiPath);
  core.info(`Installing Processing msi package: ${resolved}`);
  await execFileAsync("msiexec", ["/i", resolved, "/qn", "/norestart"]);

  const candidates = [
    path.join(process.env["ProgramFiles"] ?? "C:\\Program Files", "Processing"),
    path.join(
      process.env["LOCALAPPDATA"] ?? "",
      "Programs",
      "Processing"
    ),
  ].filter((candidate) => candidate.length > 0 && fs.existsSync(candidate));

  const installDir = candidates[0] ?? "C:\\Program Files\\Processing";
  core.addPath(installDir);
  return installDir;
}

export default installAsset;
