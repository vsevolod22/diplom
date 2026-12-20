"""Create an operator-owned ENV source outside the repository; never activate/deploy.

Manual command (no secret in argv/history):
  python3 -I scripts/provision-openai-environment.py --create
Output: ~/.diplom-openai/server.env, directory 0700/file 0600, no overwrite.
Later deployment may inject this into the API process environment ONLY. The API
reads OPENAI_API_KEY, never this file. Do not source it in frontend/build shells,
copy it into an image, pass it to a worker, or print/inspect the resolved ENV.
"""

import argparse
import getpass
import os
from pathlib import Path
import pwd
import re
import resource
import stat
import sys
import warnings


def provision():
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise ValueError('interactive terminal required')
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    os.umask(0o077)
    # Account database, not an arbitrary HOME/XDG/CLI destination override.
    home = Path(pwd.getpwuid(os.getuid()).pw_dir)
    repository = Path(__file__).resolve().parents[1]
    destination = home / '.diplom-openai'
    if destination.resolve().is_relative_to(repository):
        raise ValueError('unsafe destination')
    directory_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    home_fd = os.open(home, directory_flags)
    directory_fd = None
    file_fd = None
    created = False
    try:
        info = os.fstat(home_fd)
        if info.st_uid != os.getuid() or info.st_mode & 0o022:
            raise ValueError('unsafe directory')
        try:
            os.mkdir('.diplom-openai', mode=0o700, dir_fd=home_fd)
        except FileExistsError:
            pass
        directory_fd = os.open('.diplom-openai', directory_flags, dir_fd=home_fd)
        info = os.fstat(directory_fd)
        if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700:
            raise ValueError('unsafe directory')
        # Refuse any existing file, symlink or rotation; never read its contents.
        try:
            os.stat('server.env', dir_fd=directory_fd, follow_symlinks=False)
        except FileNotFoundError:
            pass
        else:
            raise ValueError('already provisioned')
        with warnings.catch_warnings():
            warnings.simplefilter('error', getpass.GetPassWarning)
            key = getpass.getpass('New OpenAI API key (hidden; OpenAI stays disabled): ')
        if re.fullmatch(r'[A-Za-z0-9_-]{16,512}', key) is None:
            raise ValueError('invalid credential')
        file_fd = os.open(
            'server.env', os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=directory_fd
        )
        created = True
        payload = bytearray(('OPENAI_ENABLED=false\nOPENAI_API_KEY=' + key + '\n').encode('ascii'))
        del key
        try:
            written = 0
            while written < len(payload):
                count = os.write(file_fd, memoryview(payload)[written:])
                if count <= 0:
                    raise OSError('write failed')
                written += count
            os.fsync(file_fd)
            os.fsync(directory_fd)
        finally:
            payload[:] = b'\x00' * len(payload)
    except BaseException:
        if created and directory_fd is not None:
            os.unlink('server.env', dir_fd=directory_fd)
        raise
    finally:
        if file_fd is not None:
            os.close(file_fd)
        if directory_fd is not None:
            os.close(directory_fd)
        os.close(home_fd)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('--create', action='store_true')
    args = parser.parse_args(argv)
    if not args.create:
        parser.print_help()
        return 0
    try:
        provision()
    except BaseException:
        print(
            'OpenAI ENV provisioning refused; no secret output. Check terminal, ownership and existing destination.',
            file=sys.stderr,
        )
        return 1
    print('Created ~/.diplom-openai/server.env (0600). OpenAI remains disabled; no deployment performed.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
