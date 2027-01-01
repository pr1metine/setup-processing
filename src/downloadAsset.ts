import * as fs from "fs";
import * as path from "path";
import * as core from "@actions/core";
import * as tc from "@actions/tool-cache";
import { ArchiveType, DownloadedAsset, PackageKind, ReleaseAsset } from "./types";

const INSTALLER_PRIORITY: Partial<Record<NodeJS.Platform, PackageKind[]>> = {
  linux: ["snap", "deb", "archive"],
  darwin: ["dmg", "archive"],
  win32: ["msi", "archive"],
};

function getPackageKind(assetName: string): PackageKind {
  const lower = assetName.toLowerCase();
  if (lower.endsWith(".snap")) {
    return "snap";
  }
  if (lower.endsWith(".deb")) {
    return "deb";
  }
  if (lower.endsWith(".dmg")) {
    return "dmg";
  }
  if (lower.endsWith(".msi")) {
    return "msi";
  }
  if (lower.endsWith(".flatpak")) {
    return "unsupported";
  }
  return "archive";
}

/**
 * Download a specified asset from a GitHub Release.
 *
 * If no assetName is given, `setup-processing` tries to infer the
 * assetName based on the OS and CPU architecture of the GitHub runner,
 * preferring native installers (.snap, .deb, .dmg, .msi) when available.
 *
 * @param assets Available assets for a Processing release
 * @param assetName Name of the specified asset to be downloaded
 * @returns Downloaded asset metadata and path (extracted for archives)
 */
async function downloadAsset(
  assets: ReleaseAsset[],
  assetName?: string
): Promise<DownloadedAsset> {
  let asset = getAssetByName(assets, assetName);
  if (asset === undefined) {
    throw new Error(
      `The given archive name does not exist: ${
        assetName ?? "(Infered, please open an issue for this)"
      }

      Available choices were: ${JSON.stringify(
        assets.map((asset) => asset.name)
      )}
      `
    );
  }
  const kind = getPackageKind(asset.name);
  if (kind === "unsupported") {
    throw new Error(
      `Unsupported installer format for asset "${asset.name}". Please specify a different asset-name.`
    );
  }

  core.info(`Downloading release asset "${asset.name}"`);
  const downloadedPath = await tc.downloadTool(asset.url);

  if (kind !== "archive") {
    const ext = path.extname(asset.name).toLowerCase();
    const installerPath =
      ext && !downloadedPath.toLowerCase().endsWith(ext)
        ? `${downloadedPath}${ext}`
        : downloadedPath;
    if (installerPath !== downloadedPath) {
      await fs.promises.rename(downloadedPath, installerPath);
    }
    return { path: installerPath, name: asset.name, kind };
  }

  const extractedPath = await extractTool(
    downloadedPath,
    asset.content_type,
    asset.name
  );
  return { path: extractedPath, name: asset.name, kind };
}

function getAssetByName(
  assets: ReleaseAsset[],
  assetName?: string,
  os: NodeJS.Platform = process.platform,
  arch: NodeJS.Architecture = process.arch
): ReleaseAsset | undefined {
  if (assetName !== undefined) {
    return assets.find((asset) => asset.name === assetName);
  }

  core.info(`Infering correct asset file name (os=${os}, arch=${arch})...`);
  const matchers = getMatchers(os, arch);
  const matching = assets.filter((asset) =>
    matchers.every((matcher) => asset.name.match(matcher) !== null)
  );
  const priority = INSTALLER_PRIORITY[os] ?? ["archive"];
  for (const preferredKind of priority) {
    const match = matching.find(
      (asset) => getPackageKind(asset.name) === preferredKind
    );
    if (match !== undefined) {
      return match;
    }
  }
  return undefined;
}
function getMatchers(os: NodeJS.Platform, arch: NodeJS.Architecture): RegExp[] {
  let out = new Array<RegExp>();
  switch (os) {
    case "win32":
      out.push(/.*windows.*/);
      break;
    case "linux":
      out.push(/.*linux.*/);
      break;
    case "darwin":
      out.push(/.*macos.*/);
      break;
    default:
      throw new Error(`Unsupported platform ${os}. Please open an issue`);
  }

  switch (arch) {
    case "arm":
      out.push(/.*(arm32|armv6hf).*/);
      break;
    case "arm64":
      out.push(/.*(arm64|aarch64).*/);
      break;
    case "x64":
      out.push(/.*(x64|linux64|windows64|macosx).*/);
      break;
    // Apparently no x86 32 bit
    default:
      throw new Error(`Unsupported architecture ${arch}. Please open an issue`);
  }

  return out;
}
function extractTool(
  downloadPath: string,
  type: ArchiveType,
  assetName: string
): Promise<string> {
  const lower = assetName.toLowerCase();
  switch (type) {
    case "application/x-zip-compressed":
      core.warning(
        `Asset type of ${downloadPath} is "${type}". Assumed to be zip`
      );
    case "application/zip":
      return tc.extractZip(downloadPath, "extracted-processing");

    case "application/x-compressed":
      core.warning(
        `Asset type of ${downloadPath} is "${type}". Assumed to be gzip`
      );
    case "application/gzip":
      return tc.extractTar(downloadPath, "extracted-processing");

    case "application/octet-stream":
    case "binary/octet-stream":
      if (lower.endsWith(".zip")) {
        return tc.extractZip(downloadPath, "extracted-processing");
      }
      core.warning(
        `Asset type of ${downloadPath} is "${type}". Assumed to be gzip`
      );
      return tc.extractTar(downloadPath, "extracted-processing");

    default:
      throw new Error(
        `Asset "${assetName}" with content type "${type}" is not a supported archive`
      );
  }
}

export { getPackageKind, getAssetByName };
export default downloadAsset;
