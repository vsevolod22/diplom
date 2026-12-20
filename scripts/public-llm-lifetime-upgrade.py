"""Private pipe protocol; all filesystem operations are relative to held dirfds.
flock coordinates cooperating helpers, not arbitrary same-user writers. The Node
operation directory is the persistent crash HOLD; never remove it here.
"""

import base64
from collections import namedtuple
import fcntl
import json
import os
import stat
import sys

NAMES = ('openai-deployment.json', 'moduleapi-deployment.json')
BACKUP = '.lifetime-10usd.original'
PENDING = '.lifetime-10usd.pending'
FIELD = 'LLM_QUOTA_LIFETIME_USER_COST_MICROS'


def need(value):
    if not value:
        raise ValueError('hold')


StableStamp = namedtuple('StableStamp', 'dev ino mode uid gid nlink size mtime_ns ctime_ns')


def stable_stamp(value):
    # Reads can change atime; it is not evidence of descriptor mutation.
    return StableStamp(
        value.st_dev,
        value.st_ino,
        value.st_mode,
        value.st_uid,
        value.st_gid,
        value.st_nlink,
        value.st_size,
        value.st_mtime_ns,
        value.st_ctime_ns,
    )


def unique(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result)
        result[key] = value
    return result


def line():
    value = sys.stdin.buffer.readline(65538)
    need(value.endswith(b'\n') and len(value) <= 65537)
    return value


def emit(value):
    print(json.dumps(value), flush=True)


def encode(value):
    return base64.b64encode(value).decode('ascii')


def main():
    request = json.loads(line(), object_pairs_hook=unique, parse_constant=lambda _: need(False))
    need(set(request) == {'settings', 'apply'} and type(request['apply']) is bool)
    path = request['settings']
    need(os.path.isabs(path) and os.path.normpath(path) == path)
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    directory = os.open('/', flags)
    # Walk without following aliases, retaining the actual protected directory.
    for part in path.split('/')[1:]:
        next_fd = os.open(part, flags, dir_fd=directory)
        os.close(directory)
        directory = next_fd
    try:
        fcntl.flock(directory, fcntl.LOCK_EX | fcntl.LOCK_NB)
        parent = os.fstat(directory)
        need(parent.st_uid == os.getuid() and stat.S_IMODE(parent.st_mode) == 0o700)

        def fence():
            current = os.open('/', flags)
            try:
                for part in path.split('/')[1:]:
                    following = os.open(part, flags, dir_fd=current)
                    os.close(current)
                    current = following
                now = os.fstat(current)
                need(
                    (now.st_dev, now.st_ino, now.st_uid, now.st_mode)
                    == (parent.st_dev, parent.st_ino, parent.st_uid, parent.st_mode)
                )
            finally:
                os.close(current)

        def capture(name):
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
            try:
                before = os.fstat(fd)
                need(
                    stat.S_ISREG(before.st_mode)
                    and before.st_uid == os.getuid()
                    and stat.S_IMODE(before.st_mode) == 0o600
                    and before.st_nlink == 1
                    and before.st_size <= 16384
                )
                saved_stamp = stable_stamp(before)
                data = os.read(fd, 16385)
                need(0 < len(data) == before.st_size <= 16384 and stable_stamp(os.fstat(fd)) == saved_stamp)
                need(stable_stamp(os.stat(name, dir_fd=directory, follow_symlinks=False)) == saved_stamp)
                return data, saved_stamp
            finally:
                os.close(fd)

        def absent(name):
            try:
                os.stat(name, dir_fd=directory, follow_symlinks=False)
            except FileNotFoundError:
                return
            raise ValueError('collision')

        def create(name, data):
            fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=directory)
            try:
                os.fchmod(fd, 0o600)
                view = memoryview(data)
                while view:
                    count = os.write(fd, view)
                    need(count > 0)
                    view = view[count:]
                os.fsync(fd)
            finally:
                os.close(fd)
            os.fsync(directory)
            saved = capture(name)
            need(saved[0] == data)
            return saved

        originals = {name: capture(name) for name in NAMES}
        replacements = {}
        for name in NAMES:
            value = json.loads(
                originals[name][0].decode('utf-8'),
                object_pairs_hook=unique,
                parse_constant=lambda _: need(False),
            )
            need(value['monetaryLimit'] == 'uncapped' and value['environment'][FIELD] == '5000000')
            value['environment'][FIELD] = '10000000'
            if name == NAMES[1]:
                need(value['openai']['environment'][FIELD] == '5000000')
                value['openai']['environment'][FIELD] = '10000000'
            replacement = (json.dumps(value, ensure_ascii=True, indent=2) + '\n').encode()
            need(len(replacement) <= 16384)
            replacements[name] = replacement
            for suffix in (BACKUP, PENDING):
                absent(name + suffix)
        fence()
        need(all(capture(name) == originals[name] for name in NAMES))
        emit(
            {
                'before': {name: encode(originals[name][0]) for name in NAMES},
                'after': {name: encode(replacements[name]) for name in NAMES},
            }
        )
        need(line() == b'COMMIT\n')
        published = dict(originals)
        backups, pending = {}, {}

        def verify():
            fence()
            need(all(capture(name) == published[name] for name in NAMES))
            need(all(capture(name + BACKUP) == saved for name, saved in backups.items()))
            need(all(capture(name + PENDING) == saved for name, saved in pending.items()))
            for name in NAMES:
                if name not in backups:
                    absent(name + BACKUP)
                if name not in pending:
                    absent(name + PENDING)

        verify()
        if request['apply']:
            # Save BOTH exact originals before publishing EITHER descriptor.
            for name in NAMES:
                backups[name] = create(name + BACKUP, originals[name][0])
                pending[name] = create(name + PENDING, replacements[name])
            verify()
            emit({'status': 'ready'})
            for name, command in zip(NAMES, (b'PUBLISH_OPENAI\n', b'PUBLISH_MODULEAPI\n')):
                need(line() == command)
                verify()
                saved = pending[name]
                os.rename(name + PENDING, name, src_dir_fd=directory, dst_dir_fd=directory)
                os.fsync(directory)
                published[name] = capture(name)
                need(
                    published[name][0] == replacements[name]
                    and published[name][1].ino == saved[1].ino
                    and published[name][1].dev == saved[1].dev
                )
                del pending[name]
                verify()
                if name == NAMES[0]:
                    emit({'status': 'published-openai'})
        emit(
            {
                'status': 'applied' if request['apply'] else 'check',
                'bytes': {name: encode(published[name][0]) for name in NAMES},
            }
        )
        need(line() == b'ACK\n')
        verify()
    finally:
        os.close(directory)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        sys.stderr.write('LIFETIME_UPGRADE_HOLD\n')
        sys.exit(1)
