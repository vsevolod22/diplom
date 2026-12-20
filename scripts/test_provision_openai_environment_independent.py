"""Exercise provision() only against a synthetic account home, never operator ENV."""

import contextlib
import importlib.util
import io
import os
from pathlib import Path
import stat
import tempfile
import types
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    'independent_provision', Path(__file__).with_name('provision-openai-environment.py')
)
provisioner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(provisioner)
KEY = 'synthetic_not_a_real_key_12345'


class ProvisionTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.home = Path(self.temporary.name)
        self.home.chmod(0o700)
        self.destination = self.home / '.diplom-openai'
        patches = [
            patch.object(
                provisioner.pwd, 'getpwuid', return_value=types.SimpleNamespace(pw_dir=str(self.home))
            ),
            patch.object(provisioner.sys.stdin, 'isatty', return_value=True),
            patch.object(provisioner.sys.stderr, 'isatty', return_value=True),
            patch.object(provisioner.resource, 'setrlimit'),
            patch.object(provisioner.os, 'umask'),
            patch.object(provisioner.getpass, 'getpass', return_value=KEY),
        ]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)

    def run_main(self):
        out, err = io.StringIO(), io.StringIO()
        # isatty checks must stay synthetic after stderr redirection.
        with (
            contextlib.redirect_stdout(out),
            contextlib.redirect_stderr(err),
            patch.object(err, 'isatty', return_value=True),
        ):
            result = provisioner.main(['--create'])
        self.assertNotIn(KEY, out.getvalue() + err.getvalue())
        return result

    def test_hidden_disabled_permissions_and_no_overwrite(self):
        self.assertEqual(self.run_main(), 0)
        target = self.destination / 'server.env'
        self.assertEqual(stat.S_IMODE(self.destination.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o600)
        self.assertEqual(target.read_text(), 'OPENAI_ENABLED=false\nOPENAI_API_KEY=' + KEY + '\n')
        provisioner.getpass.getpass.assert_called_once()
        self.assertEqual(self.run_main(), 1)
        self.assertEqual(provisioner.getpass.getpass.call_count, 1)

    def test_unsafe_home_modes_refused_before_prompt(self):
        for mode in [0o777, 0o770, 0o702]:
            self.home.chmod(mode)
            self.assertEqual(self.run_main(), 1)
        provisioner.getpass.getpass.assert_not_called()

    def test_directory_symlink_and_unsafe_mode(self):
        other = self.home / 'other'
        other.mkdir(mode=0o700)
        self.destination.symlink_to(other, target_is_directory=True)
        self.assertEqual(self.run_main(), 1)
        self.destination.unlink()
        self.destination.mkdir(mode=0o755)
        self.assertEqual(self.run_main(), 1)
        provisioner.getpass.getpass.assert_not_called()

    def test_existing_file_and_dangling_symlink_are_never_read(self):
        self.destination.mkdir(mode=0o700)
        target = self.destination / 'server.env'
        target.symlink_to(self.home / 'missing')
        self.assertEqual(self.run_main(), 1)
        target.unlink()
        target.write_text('existing synthetic content')
        self.assertEqual(self.run_main(), 1)
        self.assertEqual(target.read_text(), 'existing synthetic content')
        provisioner.getpass.getpass.assert_not_called()

    def test_invalid_input_no_raw_secret_and_failed_write_unlinks(self):
        for key in ['', KEY + '\n', 'x' * 513]:
            with patch.object(provisioner.getpass, 'getpass', return_value=key):
                self.assertEqual(self.run_main(), 1)
            self.assertFalse((self.destination / 'server.env').exists())
        with patch.object(provisioner.os, 'write', side_effect=OSError(KEY)):
            self.assertEqual(self.run_main(), 1)
        self.assertFalse((self.destination / 'server.env').exists())

    def test_repository_destination_and_home_symlink_refused(self):
        # Synthetic repository root contains the synthetic account home.
        fake_script = self.home / 'scripts' / 'provision.py'
        with patch.object(provisioner, '__file__', str(fake_script)):
            self.assertEqual(self.run_main(), 1)
        linked_home = self.home / 'linked-home'
        linked_home.symlink_to(self.home, target_is_directory=True)
        with patch.object(
            provisioner.pwd, 'getpwuid', return_value=types.SimpleNamespace(pw_dir=str(linked_home))
        ):
            self.assertEqual(self.run_main(), 1)
        provisioner.getpass.getpass.assert_not_called()

    def test_wrong_owner_and_noninteractive_refused(self):
        original = os.fstat

        def wrong_owner(fd):
            value = original(fd)
            return types.SimpleNamespace(st_uid=os.getuid() + 1, st_mode=value.st_mode)

        with patch.object(provisioner.os, 'fstat', side_effect=wrong_owner):
            self.assertEqual(self.run_main(), 1)
        with patch.object(provisioner.sys.stdin, 'isatty', return_value=False):
            self.assertEqual(self.run_main(), 1)
        provisioner.getpass.getpass.assert_not_called()


if __name__ == '__main__':
    unittest.main()
