type Repository = {
  owner: string;
  repo: string;
};

type ArchiveType =
  | "application/zip"
  | "application/gzip"
  | "application/octet-stream"
  | "application/x-compressed"
  | "application/x-zip-compressed"
  | "application/x-debian-package"
  | "application/vnd.debian.binary-package"
  | "application/x-apple-diskimage"
  | "application/x-msdownload"
  | "application/x-msi"
  | "application/x-ms-installer"
  | "binary/octet-stream";

type PackageKind = "archive" | "snap" | "deb" | "dmg" | "msi" | "unsupported";

type DownloadedAsset = {
  path: string;
  name: string;
  kind: PackageKind;
};

type ReleaseAsset = {
  name: string;
  url: string;
  content_type: ArchiveType;
};

type Release = {
  tag: string;
  assets: ReleaseAsset[];
};

export {
  Repository,
  ArchiveType,
  PackageKind,
  DownloadedAsset,
  ReleaseAsset,
  Release,
};
