"""No listeners/DNS/dials: real CONNECT transfer loop with mocked I/O."""

import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock, patch

sys.path.insert(0, os.path.dirname(__file__))
import proxy


class PublicImagesV2Tests(unittest.TestCase):
    def test_host_caps_and_legacy_are_exact(self):
        legacy = object.__new__(proxy.Handler)
        current = object.__new__(proxy.PublicImageV2Handler)
        self.assertEqual(legacy.default_policy.hosts, proxy.HOSTS)
        self.assertEqual(current.default_policy.hosts, proxy.HOSTS | {'codeload.github.com'})
        for host in proxy.HOSTS:
            self.assertEqual(legacy.byte_limit(host), 64 * 1024**2)
            expected = 272 if host in {'registry-1.docker.io', 'production.cloudfront.docker.com'} else 64
            self.assertEqual(current.byte_limit(host), expected * 1024**2)
        self.assertEqual(current.byte_limit('codeload.github.com'), 64 * 1024**2)
        self.assertEqual(proxy.PublicImageV2Handler.tunnel_idle_timeout, 30)
        self.assertEqual(proxy.PublicImageV2Handler.tunnel_socket_timeout, 35)

    def test_github_connect_denials_do_not_dial(self):
        for handler, authority in (
            (proxy.Handler, 'api.github.com:443'),
            (proxy.Handler, 'codeload.github.com:443'),
            (proxy.PublicImageV2Handler, 'api.github.com:443'),
            (proxy.PublicImageV2Handler, 'codeload.github.com:80'),
            (proxy.PublicImageV2Handler, 'codeload.github.com.example:443'),
            (proxy.PublicImageV2Handler, 'github.com:443'),
        ):
            with (
                self.subTest(handler=handler.__name__, authority=authority),
                patch.object(proxy, 'dial') as dial,
            ):
                request = Mock()
                request.recv.return_value = (
                    f'CONNECT {authority} HTTP/1.1\r\nHost: {authority}\r\n\r\n'.encode()
                )
                handler(request, ('synthetic', 0), SimpleNamespace())
                dial.assert_not_called()
                self.assertIn(b'403 Forbidden', request.sendall.call_args.args[0])

    def test_exact_limit_is_forwarded_next_byte_is_not_in_both_directions(self):
        # Reuse immutable 16KiB chunks; exercise the ACTUAL counter at 64/272MiB
        # without retaining that volume or sending any network traffic.
        chunk = b'x' * 16384
        for handler in (proxy.Handler, proxy.PublicImageV2Handler):
            policy = handler.default_policy
            for host in sorted(policy.hosts):
                for from_client in (False, True):
                    with self.subTest(handler=handler.__name__, host=host, from_client=from_client):
                        limit = object.__new__(handler).byte_limit(host)
                        request, upstream = Mock(), Mock()
                        request.recv.return_value = (
                            f'CONNECT {host}:443 HTTP/1.1\r\nHost: {host}:443\r\n\r\n'.encode()
                        )
                        source, target = (request, upstream) if from_client else (upstream, request)
                        received, sent, selects = 0, 0, 0

                        def recv(size):
                            nonlocal received
                            self.assertEqual(size, 16384)
                            received += 1
                            return chunk if received <= limit // len(chunk) else b'!'

                        def send(data):
                            nonlocal sent
                            if data.startswith(b'HTTP/1.1'):
                                self.assertEqual(data, b'HTTP/1.1 200 Connection Established\r\n\r\n')
                            else:
                                sent += len(data)

                        request.sendall.side_effect = send
                        upstream.sendall.side_effect = send
                        selector = MagicMock()

                        def select(timeout):
                            nonlocal selects
                            selects += 1
                            self.assertEqual(timeout, 30)
                            if from_client:
                                source.recv.side_effect = recv
                            return [
                                (SimpleNamespace(fileobj=source, data=target), proxy.selectors.EVENT_READ)
                            ]

                        if not from_client:
                            source.recv.side_effect = recv
                        selector.select.side_effect = select
                        with (
                            patch.object(proxy, 'dial', return_value=upstream) as dial,
                            patch.object(proxy.selectors, 'DefaultSelector') as factory,
                        ):
                            factory.return_value.__enter__.return_value = selector
                            handler(request, ('synthetic', 0), SimpleNamespace())
                        self.assertEqual(sent, limit)
                        self.assertEqual(received, limit // len(chunk) + 1)
                        self.assertEqual(selects, received)
                        if policy is proxy.PRODUCTION_POLICY:
                            dial.assert_called_once_with(host)
                        else:
                            dial.assert_called_once_with(host, policy=policy)
                        upstream.close.assert_called_once_with()

    def test_total_is_shared_between_client_and_server(self):
        request, upstream = Mock(), Mock()
        request.recv.side_effect = [
            b'CONNECT auth.docker.io:443 HTTP/1.1\r\nHost: auth.docker.io:443\r\n\r\n',
            b'abc',
            b'!',
        ]
        upstream.recv.return_value = b'def'
        selector = MagicMock()
        selector.select.side_effect = [
            [(SimpleNamespace(fileobj=request, data=upstream), 1)],
            [(SimpleNamespace(fileobj=upstream, data=request), 1)],
            [(SimpleNamespace(fileobj=request, data=upstream), 1)],
        ]
        with (
            patch.object(proxy.PublicImageV2Handler, 'byte_limit', return_value=6),
            patch.object(proxy, 'dial', return_value=upstream),
            patch.object(proxy.selectors, 'DefaultSelector') as factory,
        ):
            factory.return_value.__enter__.return_value = selector
            proxy.PublicImageV2Handler(request, ('synthetic', 0), SimpleNamespace())
        self.assertEqual(upstream.sendall.call_count, 1)
        upstream.sendall.assert_called_once_with(b'abc')
        self.assertEqual(request.sendall.call_args_list[-1].args, (b'def',))

    def test_cli_is_explicit_exact_and_does_not_bind_in_test(self):
        for argv, expected in (([], proxy.Handler), (['--public-images-v2'], proxy.PublicImageV2Handler)):
            installed = {}

            def install(sig, handler):
                installed[sig] = handler
                return 'previous-handler'

            with (
                patch.object(proxy, 'Server') as server,
                patch.object(proxy.signal, 'signal', side_effect=install) as signals,
                patch.object(proxy.threading, 'Thread') as thread,
            ):
                active = server.return_value.__enter__.return_value
                active.finish_shutdown.return_value = True
                thread.return_value.start.side_effect = lambda: installed[proxy.signal.SIGTERM](
                    proxy.signal.SIGTERM, None
                )
                thread.return_value.is_alive.return_value = False
                proxy.main(argv)
                server.assert_called_once_with(('0.0.0.0', 8080), expected)
                thread.assert_called_once_with(
                    target=active.serve_forever, kwargs={'poll_interval': 0.1}, daemon=True
                )
                active.finish_shutdown.assert_called_once_with()
                thread.return_value.join.assert_called_once_with(timeout=1)
                self.assertEqual(signals.call_args_list[-2].args, (proxy.signal.SIGTERM, 'previous-handler'))
                self.assertEqual(signals.call_args_list[-1].args, (proxy.signal.SIGINT, 'previous-handler'))
        for argv in (['--public-images-v'], ['--public-images-v2=yes'], ['--cap', '272']):
            with patch.object(proxy, 'Server') as server, patch('sys.stderr'), self.assertRaises(SystemExit):
                proxy.main(argv)
            server.assert_not_called()


if __name__ == '__main__':
    unittest.main()
