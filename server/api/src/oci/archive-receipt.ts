// Both archive profiles bind the scanner output to the same image and ordered layer inventory.
export type ArchiveReceipt = {
  registry: string;
  repository: string;
  digest: `sha256:${string}`;
  configDigest: `sha256:${string}`;
  platform: string;
  layerDigests: string[];
  diffIds: string[];
  archiveSha256: string;
  profileVersion: string;
  resourcePolicyVersion: string;
  checksVersion: string;
};

export type ArchiveBinding = { receipt: ArchiveReceipt; archivePath: string };
