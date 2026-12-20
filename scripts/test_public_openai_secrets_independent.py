"""Synthetic FD/volume qualification. Never invokes Docker or real provisioning CLI."""

import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import types
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


bridge = load('independent_secret_bridge', ROOT / 'scripts/openai-secret-provision.py')
initializer = load('independent_secret_initializer', ROOT / 'server/deploy/openai-secret-init.py')
KEY = b'synthetic_not_a_real_key_123456789'
PAYLOAD = b'OPENAI_ENABLED=false\nOPENAI_API_KEY=' + KEY + b'\n'
IMAGE = 'sha256:' + 'a' * 64
CLAIM = 'b' * 32
LOCK = 'c' * 64
INIT = 'd' * 64


class SecretsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.home = Path(self.temp.name)
        self.home.chmod(0o700)
        directory = self.home / '.diplom-openai'
        directory.mkdir(mode=0o700)
        self.source = directory / 'server.env'
        self.source.write_bytes(PAYLOAD)
        self.source.chmod(0o600)

    def test_source_fd_metadata_nofollow_and_no_read(self):
        with patch.object(bridge.os, 'read', side_effect=AssertionError('host must not read key')):
            directory, source = bridge.open_source(self.home, os.getuid())
        self.assertEqual(os.fstat(source).st_size, len(PAYLOAD))
        os.close(source)
        os.close(directory)
        for mode in [0o644, 0o400, 0o666]:
            self.source.chmod(mode)
            with self.assertRaises(bridge.Refusal):
                bridge.open_source(self.home, os.getuid())
        self.source.unlink()
        self.source.symlink_to(self.home / 'missing')
        with self.assertRaises(bridge.Refusal):
            bridge.open_source(self.home, os.getuid())

    def test_source_rejects_hardlinks_unsafe_ancestors_and_directory_symlinks(self):
        linked = self.home / 'hardlink'
        os.link(self.source, linked)
        with self.assertRaises(bridge.Refusal):
            bridge.open_source(self.home, os.getuid())
        linked.unlink()
        directory = self.source.parent
        directory.chmod(0o755)
        with self.assertRaises(bridge.Refusal):
            bridge.open_source(self.home, os.getuid())
        directory.chmod(0o700)
        self.home.chmod(0o777)
        with self.assertRaises(bridge.Refusal):
            bridge.open_source(self.home, os.getuid())
        self.home.chmod(0o700)
        original = self.home / 'original'
        directory.rename(original)
        directory.symlink_to(original, target_is_directory=True)
        with self.assertRaises(bridge.Refusal):
            bridge.open_source(self.home, os.getuid())

    def test_initializer_empty_directory_permissions_nooverwrite_and_symlink(self):
        destination = self.home / 'volume'
        destination.mkdir(mode=0o700)
        # Synthetic owner seam avoids root/chown of any real account data.
        initializer.initialize(destination, io.BytesIO(PAYLOAD), owner=(os.geteuid(), os.getegid()))
        target = destination / 'server.env'
        self.assertEqual(target.read_bytes(), PAYLOAD)
        self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o400)
        self.assertEqual(stat.S_IMODE(destination.stat().st_mode), 0o700)
        with self.assertRaises(initializer.Refusal):
            initializer.initialize(destination, io.BytesIO(PAYLOAD), owner=(os.geteuid(), os.getegid()))
        self.assertEqual(target.read_bytes(), PAYLOAD)
        link = self.home / 'linked-volume'
        link.symlink_to(destination)
        with self.assertRaises(OSError):
            initializer.initialize(link, io.BytesIO(PAYLOAD))

    def test_initializer_rejects_payload_before_file_creation_and_quarantines_partial_write(self):
        for index, payload in enumerate(
            [
                PAYLOAD.replace(b'false', b'true'),
                PAYLOAD + b'EXTRA=1\n',
                PAYLOAD.replace(b'\n', b'\r\n'),
                b'x' * 550,
            ]
        ):
            destination = self.home / ('bad-' + str(index))
            destination.mkdir(mode=0o700)
            with self.assertRaises(initializer.Refusal):
                initializer.initialize(destination, io.BytesIO(payload), owner=(os.geteuid(), os.getegid()))
            self.assertEqual(list(destination.iterdir()), [])
        destination = self.home / 'partial'
        destination.mkdir(mode=0o700)
        with patch.object(initializer.os, 'write', return_value=0), self.assertRaises(initializer.Refusal):
            initializer.initialize(destination, io.BytesIO(PAYLOAD), owner=(os.geteuid(), os.getegid()))
        self.assertTrue((destination / 'server.env').exists())
        with self.assertRaises(initializer.Refusal):
            initializer.initialize(destination, io.BytesIO(PAYLOAD), owner=(os.geteuid(), os.getegid()))

    def test_fixed_initializer_main_rejects_args_and_identity_without_executing(self):
        with (
            patch.object(initializer.resource, 'setrlimit'),
            patch.object(initializer.os, 'umask'),
            patch.object(initializer.signal, 'signal'),
            patch.object(initializer.signal, 'alarm'),
            patch.object(initializer.os, 'geteuid', return_value=0),
            patch.object(initializer.os, 'getegid', return_value=0),
            patch.object(initializer, 'initialize') as initialize,
        ):
            self.assertEqual(initializer.main(['--initialize', '--path=/foreign']), 64)
            initialize.assert_not_called()
            self.assertEqual(initializer.main(['--initialize']), 0)
            self.assertEqual(initialize.call_args.args[0], '/run/openai-secrets')

    def run_bridge(self, failure=None, tamper_initializer=False):
        calls = []

        def run(argv, **kwargs):
            calls.append((argv, kwargs))
            self.assertEqual(set(kwargs['env']), {'HOME', 'PATH'})
            self.assertEqual(kwargs['stderr'], subprocess.DEVNULL)
            self.assertTrue(kwargs['close_fds'])
            self.assertLessEqual(kwargs['timeout'], 25)
            self.assertNotIn(KEY.decode(), repr(argv) + repr(kwargs['env']))
            operation = argv[3:]
            if operation[:1] == ['start']:
                self.assertIsInstance(kwargs['stdin'], int)
                self.assertEqual(os.fstat(kwargs['stdin']).st_ino, self.source.stat().st_ino)
                if failure == 'timeout':
                    raise subprocess.TimeoutExpired(argv, 25, stderr=KEY)
                if failure == 'init':
                    return types.SimpleNamespace(returncode=1, stdout=KEY)
            if operation[:2] == ['image', 'inspect']:
                # Exact reviewed packaged-image descriptor; no full Config/ENV read.
                output = json.dumps(
                    [
                        IMAGE,
                        'linux',
                        ['/usr/local/bin/python3', '-I', '-S', '-B', '/opt/openai-secret-init.py'],
                        ['--initialize'],
                        '0:0',
                        '/',
                        None,
                        None,
                        'v1',
                    ]
                ).encode()
                if tamper_initializer:
                    checkout = self.home / 'checkout/server/deploy'
                    checkout.mkdir(parents=True)
                    (checkout / 'openai-secret-init.py').write_text(
                        'raise RuntimeError("mutated checkout must not execute")'
                    )
            elif operation[:2] == ['volume', 'ls']:
                output = b'openai-secrets\n' if failure == 'existing' else b''
            elif operation[:2] == ['volume', 'inspect']:
                output = json.dumps([{bridge.LABEL: 'v1', bridge.CLAIM_LABEL: CLAIM}, 'local', None]).encode()
            elif operation[:1] == ['create']:
                output = (
                    LOCK
                    if '--name' in operation and operation[operation.index('--name') + 1] == bridge.LOCK_NAME
                    else INIT
                ).encode()
            else:
                output = b''
            return types.SimpleNamespace(returncode=0, stdout=output)

        def opener(_home, uid):
            return bridge.open_source(self.home, uid)

        with (
            patch.object(bridge.uuid, 'uuid4', return_value=types.SimpleNamespace(hex=CLAIM)),
            patch.object(bridge.pwd, 'getpwuid', return_value=types.SimpleNamespace(pw_dir=str(self.home))),
            patch.object(bridge.os, 'read', side_effect=AssertionError('host key read forbidden')),
        ):
            if failure:
                with self.assertRaises(bridge.Refusal) as refused:
                    bridge.provision(IMAGE, run=run, source_opener=opener)
                self.assertNotIn(KEY.decode(), str(refused.exception))
            else:
                bridge.provision(IMAGE, run=run, source_opener=opener)
        return [argv[3:] for argv, _ in calls]

    def test_fd_stdin_and_exclusive_success_sequence_no_secret_artifacts(self):
        before = self.source.read_bytes()
        calls = self.run_bridge()
        self.assertEqual(
            [c[0] for c in calls],
            ['image', 'create', 'volume', 'ps', 'volume', 'volume', 'create', 'start', 'rm', 'rm'],
        )
        self.assertEqual(calls[-2:], [['rm', INIT], ['rm', LOCK]])
        for command in [calls[1], calls[6]]:
            for flag in [
                '--network=none',
                '--log-driver=none',
                '--pull=never',
                '--read-only',
                '--cap-drop=ALL',
            ]:
                self.assertIn(flag, command)
            self.assertFalse(any('env-file' in word or word == '--env' for word in command))
        self.assertEqual(self.source.read_bytes(), before)
        self.assertEqual(sorted(p.name for p in self.source.parent.iterdir()), ['server.env'])

    def test_failures_keep_lock_and_volume_no_blind_retry_or_delete(self):
        for failure in ['timeout', 'init', 'existing']:
            calls = self.run_bridge(failure)
            self.assertFalse(any(c[:2] == ['volume', 'rm'] for c in calls))
            self.assertNotIn(['rm', LOCK], calls)
            self.assertLessEqual(sum(c[0] == 'start' for c in calls), 1)
            if failure != 'existing':
                self.assertEqual(calls[-1], ['rm', '--force', INIT])
            else:
                self.assertFalse(any(c[:2] == ['volume', 'create'] for c in calls))

    def test_provision_main_sanitizes_exception_without_raw_secret_or_fingerprint(self):
        output, errors = io.StringIO(), io.StringIO()
        with (
            patch.object(bridge, 'provision', side_effect=OSError(KEY.decode())),
            patch.object(bridge.resource, 'setrlimit'),
            patch.object(bridge.os, 'umask'),
            contextlib.redirect_stdout(output),
            contextlib.redirect_stderr(errors),
        ):
            result = bridge.main(['--provision', '--image', IMAGE])
        self.assertEqual(result, 74)
        self.assertEqual(output.getvalue(), '')
        self.assertEqual(errors.getvalue(), 'OPENAI_SECRET_PROVISION_E74\n')

    def test_p2_3_checkout_mutation_cannot_change_immutable_initializer_execution(self):
        with patch.object(bridge, '__file__', str(self.home / 'checkout/scripts/openai-secret-provision.py')):
            calls = self.run_bridge(tamper_initializer=True)
        self.assertEqual(calls[0][:2], ['image', 'inspect'])
        command = next(c for c in calls if c[:1] == ['create'] and bridge.INIT_NAME in c)
        self.assertEqual(command[-1], IMAGE)
        self.assertFalse(any('type=bind' in value for value in command))
        self.assertFalse(any('checkout' in value for value in command))
        self.assertFalse(any(value.startswith('--entrypoint') for value in command))

    def test_p2_3_bad_image_contract_refuses_before_source_fd_or_mutation(self):
        descriptor = [
            IMAGE,
            'linux',
            ['/usr/local/bin/python3', '-I', '-S', '-B', '/opt/openai-secret-init.py'],
            ['--initialize'],
            '0:0',
            '/',
            None,
            None,
            'v1',
        ]
        for index, invalid in [
            (0, 'sha256:' + 'e' * 64),
            (1, 'windows'),
            (2, ['/bin/sh']),
            (3, ['--initialize', '--unsafe']),
            (4, ''),
            (5, '/foreign'),
            (6, {'/foreign': {}}),
            (7, ['RUN echo unsafe']),
            (8, 'unknown'),
        ]:
            changed = list(descriptor)
            changed[index] = invalid
            calls = []

            def run(argv, **kwargs):
                calls.append(argv)
                return types.SimpleNamespace(returncode=0, stdout=json.dumps(changed).encode())

            with patch.object(bridge, 'open_source') as source:
                # Supply the actual mock explicitly: function default is bound at import.
                with self.assertRaises(bridge.Refusal) as refused:
                    bridge.provision(IMAGE, run=run, source_opener=source)
                self.assertEqual(refused.exception.code, 78)
                source.assert_not_called()
            self.assertEqual(len(calls), 1)
            self.assertEqual(calls[0][3:5], ['image', 'inspect'])

    def test_plan_builder_fixed_image_no_secret_or_shell(self):
        plan = bridge.commands(IMAGE, CLAIM)
        self.assertEqual(plan['init'][-1], IMAGE)
        self.assertFalse(any('type=bind' in word for word in plan['init']))
        self.assertFalse(any(word.startswith('--entrypoint') for word in plan['init']))
        for image in ['python:latest', 'sha256:' + 'g' * 64, IMAGE + '\n']:
            with self.assertRaises(bridge.Refusal):
                bridge.commands(image, CLAIM)
        for claim in ['', 'a' * 31, 'z' * 32, CLAIM + '\n']:
            with self.assertRaises(bridge.Refusal):
                bridge.commands(IMAGE, claim)


if __name__ == '__main__':
    unittest.main()
