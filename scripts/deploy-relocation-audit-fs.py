#!/usr/bin/python3
"""Private read-only FD session for deploy-relocation-audit.mjs. No path-read fallback."""

import fcntl
import hashlib
import json
import os
import re
import stat
import sys

STATE = '.local-public-images'
SENTINEL = '.deploy-supervisor-v1.lock'
# Reviewed identifiers only. Unknown names never leave this process, even in errors.
STATE_FILES = frozenset(
    (
        'profile.json',
        'compose.cve.json',
        'compose.images.json',
        'scan-jwt',
        'llm-profile.json',
        'compose.llm-env.json',
        'compose.llm.json',
        'llm.env',
        'key-volume.json',
        SENTINEL,
    )
)
STATE_DIRS = frozenset(
    (
        'trust',
        'db-releases',
        'deploy-adapter-v1',
        'llm-deployments',
        'llm-deployments-archive',
        'llm-deployment-archive-operations',
        'exact-recovery-compensations',
        'cve-backups',
        'cve-backups-archive',
        'cve-forward-b712',
        'cve-forward-b712-stop-ack',
        'redeployments',
        'reconciliations',
        'image-retirements-v1',
        'download-staging',
    )
)
CONTENT = {
    'profile': ('profile.json', 4096),
    'overlay': ('compose.cve.json', 16384),
    'pins': ('compose.images.json', 16384),
    'descriptor': ('descriptor.json', 4096),
}
DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
FILE_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC


class Refusal(Exception):
    pass


def need(ok, code):
    if not ok:
        raise Refusal(code)


def stamp(s):
    return [
        str(x)
        for x in (
            s.st_dev,
            s.st_ino,
            s.st_uid,
            s.st_gid,
            s.st_mode,
            s.st_nlink,
            s.st_size,
            s.st_mtime_ns,
            s.st_ctime_ns,
        )
    ]


def identity(s):
    return s.st_dev, s.st_ino, stat.S_IFMT(s.st_mode)


def safe_root(path):
    return (
        isinstance(path, str)
        and path.startswith('/')
        and path != '/'
        and len(path) <= 4096
        and len(path.split('/')) <= 128
        and os.path.normpath(path) == path
        and not re.search(r'[\x00-\x1f\x7f]', path)
    )


class Audit:
    def __init__(self, request):
        self.fds = []
        self.links = []
        self.nodes = {}
        self.contents = {}
        self.state_names = None
        try:
            need(
                isinstance(request, dict) and set(request) == {'root', 'oldRoot', 'cwd', 'uid'},
                'FS_PROTOCOL_REJECTED',
            )
            self.root, self.old = request['root'], request['oldRoot']
            self.uid = request['uid']
            need(type(self.uid) is int and self.uid >= 0, 'OWNER_UNAVAILABLE')
            need(
                safe_root(self.root)
                and safe_root(self.old)
                and not (
                    self.root == self.old
                    or self.root.startswith(self.old + '/')
                    or self.old.startswith(self.root + '/')
                ),
                'ROOTS_INVALID_OR_OVERLAP',
            )
            need(request['cwd'] == self.root, 'CWD_OR_ROOT_NOT_CANONICAL')
            self.slash = self.keep(os.open('/', DIR_FLAGS))
            self.root_fd = self.walk(self.root)
            s = os.fstat(self.root_fd)
            need(
                s.st_uid == self.uid and self.uid == os.getuid() and not s.st_mode & 0o022,
                'ROOT_OWNER_OR_MODE',
            )
            self.nodes[self.root] = (None, None, stamp(s), self.root_fd)
            self.absent_old()
            self.state_fd = self.open_dir(self.root_fd, STATE, 0o700, STATE)
            reviewed = self.catalog()
            need(
                {'profile.json', 'compose.cve.json', 'compose.images.json', 'trust', 'db-releases'}.issubset(
                    reviewed
                ),
                'REQUIRED_STATE_ENTRIES_MISSING',
            )
            for name in reviewed:
                self.node(
                    self.state_fd,
                    name,
                    0o700 if name in STATE_DIRS else 0o600,
                    name in STATE_DIRS,
                    STATE + '/' + name,
                    empty=name == SENTINEL,
                )
            self.texts = {
                key: self.read_content(key, self.state_fd, 0o600) for key in ('profile', 'overlay', 'pins')
            }
            profile = json.loads(self.texts['profile'])
            need(
                isinstance(profile, dict)
                and set(profile) == {'version', 'project', 'cve'}
                and profile['version'] == 2
                and profile['project'] == 'dip-public-images',
                'PROFILE_SCHEMA',
            )
            cve = profile['cve']
            need(
                isinstance(cve, dict)
                and set(cve) == {'version', 'release', 'manifestDigest', 'artifactSha256', 'publicKeySha256'}
                and cve['version'] == 1
                and isinstance(cve['release'], str)
                and re.fullmatch(r'db-releases/[a-z0-9][a-z0-9_-]{0,127}', cve['release'])
                and isinstance(cve['manifestDigest'], str)
                and re.fullmatch(r'sha256:[a-f0-9]{64}', cve['manifestDigest'])
                and all(
                    isinstance(cve[k], str) and re.fullmatch(r'[a-f0-9]{64}', cve[k])
                    for k in ('artifactSha256', 'publicKeySha256')
                ),
                'PROFILE_CVE_SCHEMA',
            )
            self.release = STATE + '/' + cve['release']
            releases = self.open_dir(self.state_fd, 'db-releases', 0o700, STATE + '/db-releases')
            trust = self.open_dir(self.state_fd, 'trust', 0o700, STATE + '/trust')
            release = self.open_dir(releases, cve['release'].split('/')[1], 0o555, self.release)
            db = self.open_dir(release, 'db', 0o555, self.release + '/db')
            self.node(
                trust,
                cve['publicKeySha256'] + '.pub.pem',
                0o444,
                False,
                STATE + '/trust/' + cve['publicKeySha256'] + '.pub.pem',
            )
            for parent, name, cap in (
                (release, 'bundle.bin', 512 * 1024**2),
                (db, 'trivy.db', 2 * 1024**3),
                (db, 'metadata.json', 4096),
                (release, 'descriptor.sig', 64),
            ):
                path = self.release + ('/db/' if parent == db else '/') + name
                s = self.node(parent, name, 0o444, False, path)
                need(
                    s.st_size <= cap and (name != 'descriptor.sig' or s.st_size == 64),
                    'RELEASE_METADATA_SIZE',
                )
            need(
                sorted(os.listdir(release)) == ['bundle.bin', 'db', 'descriptor.json', 'descriptor.sig']
                and sorted(os.listdir(db)) == ['metadata.json', 'trivy.db'],
                'RELEASE_LAYOUT',
            )
            self.texts['descriptor'] = self.read_content('descriptor', release, 0o444)
            self.verify(reread=False)
        except BaseException:
            self.close()
            raise

    def keep(self, fd):
        self.fds.append(fd)
        return fd

    def walk(self, path, absent=False):
        parent, spelling = self.slash, ''
        for name in path.split('/')[1:]:
            spelling += '/' + name
            try:
                before = os.stat(name, dir_fd=parent, follow_symlinks=False)
            except FileNotFoundError:
                if absent:
                    return None
                raise
            need(stat.S_ISDIR(before.st_mode) and not stat.S_ISLNK(before.st_mode), 'ROOT_SYMLINK_OR_TYPE')
            fd = self.keep(os.open(name, DIR_FLAGS, dir_fd=parent))
            need(identity(os.fstat(fd)) == identity(before), 'METADATA_CHANGED')
            # Query the opened handle, never realpath/retraverse a mutable pathname.
            if sys.platform == 'darwin':
                actual = os.fsdecode(fcntl.fcntl(fd, 50, bytes(1024)).split(b'\0', 1)[0])  # F_GETPATH
            elif sys.platform.startswith('linux'):
                actual = os.readlink('/proc/self/fd/' + str(fd))
            else:
                raise Refusal('FS_PROTOCOL_REJECTED')
            need(actual == spelling, 'ROOT_PREFIX_NOT_CANONICAL')
            self.links.append((parent, name, fd, identity(before)))
            parent = fd
        need(not absent, 'OLD_ROOT_PRESENT')
        return parent

    def absent_old(self):
        # Temporary old-path FDs are not retained across repeated verification.
        count, links = len(self.fds), len(self.links)
        try:
            self.walk(self.old, absent=True)
        finally:
            for fd in self.fds[count:]:
                os.close(fd)
            del self.fds[count:]
            del self.links[links:]

    def node(self, parent, name, mode, directory, public_path, empty=False):
        need('/' not in name and name not in ('', '.', '..'), 'FS_PATH_REJECTED')
        s = os.stat(name, dir_fd=parent, follow_symlinks=False)
        need(not stat.S_ISLNK(s.st_mode), 'METADATA_SYMLINK')
        need(stat.S_ISDIR(s.st_mode) if directory else stat.S_ISREG(s.st_mode), 'METADATA_TYPE')
        need(s.st_uid == self.uid and stat.S_IMODE(s.st_mode) == mode, 'METADATA_OWNER_OR_MODE')
        need(directory or s.st_nlink == 1, 'METADATA_HARDLINK')
        need(directory or empty or s.st_size > 0, 'METADATA_EMPTY')
        previous = self.nodes.get(public_path)
        need(previous is None or previous[2] == stamp(s), 'METADATA_CHANGED')
        self.nodes[public_path] = (parent, name, stamp(s), previous[3] if previous else None)
        return s

    def open_dir(self, parent, name, mode, public_path):
        before = self.node(parent, name, mode, True, public_path)
        fd = self.keep(os.open(name, DIR_FLAGS, dir_fd=parent))
        need(stamp(os.fstat(fd)) == stamp(before), 'METADATA_CHANGED')
        self.links.append((parent, name, fd, identity(before)))
        self.nodes[public_path] = (parent, name, stamp(before), fd)
        return fd

    def catalog(self):
        names = sorted(os.listdir(self.state_fd))
        need(len(names) <= 4096, 'STATE_CATALOG_LIMIT')
        need(
            not any(
                re.search(r'lock|pending|hold|journal|incomplete', n, re.I) for n in names if n != SENTINEL
            ),
            'OPERATION_OR_PENDING_HOLD',
        )
        need(self.state_names is None or names == self.state_names, 'STATE_CATALOG_CHANGED')
        # Raw names stay private for stable catalog comparison, never unknown-node lookup.
        self.state_names = names
        self.unreviewed_state_entries = any(n not in STATE_FILES and n not in STATE_DIRS for n in names)
        self.supervisor_sentinel = SENTINEL in names
        return [n for n in names if n in STATE_FILES or n in STATE_DIRS]

    def check_links(self):
        for parent, name, fd, original in self.links:
            current = os.stat(name, dir_fd=parent, follow_symlinks=False)
            need(identity(current) == original and identity(os.fstat(fd)) == original, 'METADATA_CHANGED')

    def read_content(self, key, parent, mode):
        # This is the ONLY content-open site. Parent handles never come from request paths.
        need(key in CONTENT and key not in self.contents, 'FS_PATH_REJECTED')
        name, cap = CONTENT[key]
        path = self.release + '/descriptor.json' if key == 'descriptor' else STATE + '/' + name
        self.check_links()
        before = self.node(parent, name, mode, False, path)
        need(before.st_size <= cap, 'METADATA_SIZE_LIMIT')
        fd = self.keep(os.open(name, FILE_FLAGS, dir_fd=parent))
        # Validate opened identity BEFORE the first byte. Never reopen by absolute path.
        need(stamp(os.fstat(fd)) == stamp(before), 'METADATA_CHANGED')
        text = self.read_fd(fd, cap, stamp(before))
        self.contents[key] = (fd, cap, stamp(before), hashlib.sha256(text.encode()).hexdigest())
        self.nodes[path] = (parent, name, stamp(before), fd)
        return text

    @staticmethod
    def read_fd(fd, cap, original):
        need(stamp(os.fstat(fd)) == original, 'METADATA_CHANGED')
        os.lseek(fd, 0, os.SEEK_SET)
        chunks, length = [], 0
        while length <= cap:
            part = os.read(fd, min(8192, cap + 1 - length))
            if not part:
                break
            chunks.append(part)
            length += len(part)
        need(
            length == int(original[6]) and length <= cap and stamp(os.fstat(fd)) == original,
            'METADATA_CHANGED',
        )
        return b''.join(chunks).decode('utf-8', errors='strict')

    def verify(self, reread=True):
        self.check_links()
        self.absent_old()
        self.catalog()
        for parent, name, original, fd in self.nodes.values():
            s = os.fstat(fd) if parent is None else os.stat(name, dir_fd=parent, follow_symlinks=False)
            need(stamp(s) == original and (fd is None or stamp(os.fstat(fd)) == original), 'METADATA_CHANGED')
        if reread:
            for fd, cap, original, sha in self.contents.values():
                need(
                    hashlib.sha256(self.read_fd(fd, cap, original).encode()).hexdigest() == sha,
                    'METADATA_CHANGED',
                )
        self.check_links()

    def snapshot(self):
        return {
            'files': self.texts,
            'identities': [
                {'path': path, 'identity': value[2]} for path, value in sorted(self.nodes.items())
            ],
            'supervisorSentinel': self.supervisor_sentinel,
            'unreviewedStateEntries': self.unreviewed_state_entries,
        }

    def close(self):
        for fd in reversed(self.fds):
            os.close(fd)
        self.fds.clear()


def message(value):
    line = json.dumps(value, separators=(',', ':'), ensure_ascii=True)
    need(len(line) <= 131072, 'FS_OUTPUT_LIMIT')
    sys.stdout.write(line + '\n')
    sys.stdout.flush()


def request():
    line = sys.stdin.buffer.readline(16385)
    need(len(line) <= 16384 and line.endswith(b'\n'), 'FS_PROTOCOL_REJECTED')
    return json.loads(line)


def main():
    audit = None
    try:
        need(len(sys.argv) == 1, 'FS_PROTOCOL_REJECTED')
        audit = Audit(request())
        message({'ok': True, 'snapshot': audit.snapshot()})
        need(request() == {'command': 'verify'}, 'FS_PROTOCOL_REJECTED')
        audit.verify()
        message({'ok': True, 'stable': True})
    except Refusal as error:
        message({'ok': False, 'code': str(error)})
    except BaseException:
        # No paths, exception text, traceback, unknown names or contents cross stdout/stderr.
        message({'ok': False, 'code': 'METADATA_OR_OBSERVATION_UNAVAILABLE'})
    finally:
        if audit is not None:
            audit.close()


if __name__ == '__main__':
    main()
