import type { ArchiveImage, ArchivePackage, ImageEntry, LayerInfo } from './contract.js';
import { check, type Member } from './reader-tar.js';

const apk = 'lib/apk/db/installed';
const dpkg = 'var/lib/dpkg/status';
const release = 'etc/os-release';
const vendorRelease = 'usr/lib/os-release';
const keyHeader =
  /-----BEGIN (?:(?:RSA|DSA|EC|OPENSSH|ENCRYPTED) )?PRIVATE KEY-----|-----BEGIN PGP PRIVATE KEY BLOCK-----/;

function osInfo(bytes?: Buffer): ArchiveImage['os'] {
  if (!bytes) {
    return;
  }

  // A hard link can refer to an inode captured under the larger package DB limit.
  check(bytes.length <= 64 * 1024);
  const fields = new Map<string, string>();
  for (const line of bytes.toString('utf8').split('\n')) {
    const match = /^(ID|VERSION_ID)=(['"]?)([a-zA-Z0-9._-]{1,64})\2\s*$/.exec(line);

    if (match) {
      fields.set(match[1], match[3]);
    }
  }
  const id = fields.get('ID');
  const version = fields.get('VERSION_ID');

  if (id && version) {
    return { id, version };
  }
}

function readPackages(bytes: Buffer | undefined, type: 'apk' | 'deb', result: Map<string, ArchivePackage>) {
  if (!bytes) {
    return;
  }

  const text = bytes.toString('utf8');
  let name = '',
    version = '',
    installed = false;
  // Scan lines without building an array proportional to the number of newlines.
  for (let at = 0; at <= text.length; ) {
    const end = text.indexOf('\n', at);
    const line = text.slice(at, end < 0 ? text.length : end).replace(/\r$/, '');
    at = end < 0 ? text.length + 1 : end + 1;

    if (type === 'apk') {
      if (line.startsWith('P:')) {
        name = line.slice(2);
      }

      if (line.startsWith('V:')) {
        version = line.slice(2);
      }
    } else {
      if (line.startsWith('Package: ')) {
        name = line.slice(9);
      }

      if (line.startsWith('Version: ')) {
        version = line.slice(9);
      }

      if (/^Status: \S+ ok installed$/.test(line)) {
        installed = true;
      }
    }

    if (line && at <= text.length) {
      continue;
    }

    if (
      (type === 'apk' || installed) &&
      /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,79}$/.test(name) &&
      /^v?\d[0-9A-Za-z.+:~_-]{0,47}$/.test(version) &&
      !name.includes('..') &&
      !version.includes('..') &&
      !/(?:secret|token|password|passwd|api[-_]?key|private[-_]?key|^gh[pousr]_|^akia|^sk-|^eyj|[a-z0-9]{28})/i.test(
        `${name}:${version}`,
      )
    ) {
      result.set(`${type}:${name}:${version}`, { name, version, type });
      check(result.size <= 10_000);
    }

    name = version = '';
    installed = false;
  }
}

type Inode = { layer: number; size: number; refs: number; metadata?: Buffer };
type Node = { entry?: ImageEntry; inode?: Inode; children?: Map<string, Node>; childLayer?: number };
type Change = { entry: ImageEntry; target: string; metadata?: Buffer };

// Keep implicit directories in a tree so deleting a subtree costs only the
// number of affected paths. A hard-linked payload is wasted at its last unlink.
export class ImageFiles {
  private readonly root: Node = {};
  private readonly layers: LayerInfo[] = [];
  private readonly pending = new Map<string, Change>();
  private readonly seen = new Set<string>();
  private metadataBytes = 32 * 1024 ** 2;
  private nodes = 250_000;

  capture({ path, size }: Member) {
    if (path === apk || path === dpkg || path === release || path === vendorRelease) {
      check(size <= (path === apk || path === dpkg ? 16 * 1024 ** 2 : 64 * 1024));
      this.metadataBytes -= size;
      check(this.metadataBytes >= 0);

      return size;
    }

    return 4096;
  }

  private find(path: string) {
    let node: Node | undefined = this.root;

    if (path) {
      for (const part of path.split('/')) {
        node = node?.children?.get(part);
      }
    }

    return node;
  }

  private discard(node: Node) {
    const inode = node.inode;

    if (inode && --inode.refs === 0) {
      this.layers[inode.layer].wastedBytes += inode.size;
    }

    node.children?.forEach((child) => this.discard(child));
  }

  collect({ path, type, target, mode, size }: Member, data: Buffer) {
    check(!this.seen.has(path));
    this.seen.add(path);
    const slash = path.lastIndexOf('/');
    const name = path.slice(slash + 1);
    const parent = slash < 0 ? '' : path.slice(0, slash);
    check(!parent.split('/').some((part) => part.startsWith('.wh.')));

    // Apply whiteouts to the lower tree only. All other changes in this tar
    // are staged until the layer has been read, regardless of record order.
    if (name.startsWith('.wh.')) {
      check(type === 'file' && size === 0);
      const directory = this.find(parent);

      if (name === '.wh..wh..opq') {
        directory?.children?.forEach((child) => this.discard(child));
        directory?.children?.clear();
      } else {
        const victim = name.slice(4);
        check(victim && victim !== '.' && victim !== '..' && !victim.startsWith('.wh.'));
        const old = directory?.children?.get(victim);

        if (old) {
          this.discard(old);
        }

        directory?.children?.delete(victim);
      }

      return;
    }

    if (!path) {
      return;
    }

    const entry: ImageEntry = {
      path,
      mode,
      size,
      layer: this.layers.length,
      type: type === 'hardlink' ? 'file' : type,
    };

    if (type === 'file' && keyHeader.test(data.subarray(0, 4096).toString('latin1'))) {
      entry.privateKey = true;
    }

    const metadata = [apk, dpkg, release, vendorRelease].includes(path) && type === 'file' ? data : undefined;
    this.pending.set(path, { entry, target, metadata });
  }

  private put({ entry, target, metadata }: Change) {
    const parts = entry.path.split('/');
    const name = parts.pop()!;
    let parent = this.root;
    for (const part of parts) {
      parent.children ??= new Map();
      let child = parent.children.get(part);

      if (!child) {
        check(--this.nodes >= 0);
        child = {};
        parent.children.set(part, child);
      }

      check(!child.entry || child.entry.type === 'directory');
      child.childLayer = entry.layer;
      parent = child;
    }
    parent.children ??= new Map();
    const old = parent.children.get(name);

    if (entry.type === 'directory' && old && (!old.entry || old.entry.type === 'directory')) {
      old.entry = entry;

      return;
    }

    const node: Node = { entry };

    if (target) {
      const source = this.find(target);
      check(source?.inode && source.entry && source !== old);
      node.inode = source.inode;
      node.inode.refs++;
      node.entry = { ...source.entry, path: entry.path, layer: entry.layer };
    } else if (entry.type === 'file') {
      node.inode = { refs: 1, layer: entry.layer, size: entry.size, metadata };
    }

    if (old) {
      // Replacing a directory must not erase a child installed in this layer.
      check(old.childLayer !== entry.layer);
      this.discard(old);
    }

    check(--this.nodes >= 0);
    parent.children.set(name, node);
  }

  finishLayer(size: number) {
    let files = 0;
    for (const change of this.pending.values()) {
      if (change.entry.type === 'directory') {
        this.put(change);
      }
    }
    for (const change of this.pending.values()) {
      if (change.entry.type === 'directory') {
        continue;
      }

      this.put(change);

      if (change.entry.type === 'file') {
        files++;
      }
    }
    this.layers.push({ size, files, wastedBytes: 0 });
    this.seen.clear();
    this.pending.clear();
  }

  result() {
    const entries: ImageEntry[] = [];
    function walk(node: Node) {
      if (node.entry) {
        entries.push(node.entry);
      }

      node.children?.forEach(walk);
    }

    walk(this.root);
    const metadata = (path: string) => this.find(path)?.inode?.metadata;
    const packages = new Map<string, ArchivePackage>();
    readPackages(metadata(apk), 'apk', packages);
    readPackages(metadata(dpkg), 'deb', packages);
    const os = osInfo(metadata(release) ?? metadata(vendorRelease));

    return { entries, layers: this.layers, packages: [...packages.values()], ...(os && { os }) };
  }
}
