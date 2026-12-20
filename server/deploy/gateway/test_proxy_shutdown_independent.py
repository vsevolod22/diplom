"""Independent lifecycle tests: no bound listeners, DNS, or real network I/O."""

import os
import select
import subprocess
import sys
import threading
import time
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock, patch

sys.path.insert(0, os.path.dirname(__file__))
import proxy


def server():
    with patch.object(proxy.socketserver.ThreadingTCPServer, '__init__', return_value=None):
        result = proxy.Server(('synthetic', 0), proxy.Handler)
    result.shutdown = Mock()
    result.server_close = Mock()
    return result


class ShutdownTests(unittest.TestCase):
    def test_term_and_int_request_bounded_shutdown_and_restore_handlers(self):
        for sig in (proxy.signal.SIGTERM, proxy.signal.SIGINT):
            installed = {}

            def install(number, handler):
                installed[number] = handler
                return 'old'

            with (
                self.subTest(signal=sig),
                patch.object(proxy, 'Server') as factory,
                patch.object(proxy.signal, 'signal', side_effect=install) as signals,
                patch.object(proxy.threading, 'Thread') as thread,
            ):
                active = factory.return_value.__enter__.return_value
                active.finish_shutdown.return_value = True

                # Repeated signals only change a boolean; no signal-handler locks.
                def start():
                    installed[sig](sig, None)
                    installed[sig](sig, None)

                thread.return_value.start.side_effect = start
                thread.return_value.is_alive.return_value = False
                proxy.main([])
                active.finish_shutdown.assert_called_once_with()
                thread.return_value.join.assert_called_once_with(timeout=1)
                self.assertEqual(signals.call_args_list[-2].args, (proxy.signal.SIGTERM, 'old'))
                self.assertEqual(signals.call_args_list[-1].args, (proxy.signal.SIGINT, 'old'))

    def test_cli_unclean_deadline_or_live_listener_is_failure_not_clean_exit(self):
        for clean, alive in ((False, False), (True, True)):
            installed = {}

            def install(number, handler):
                installed[number] = handler
                return 'old'

            with (
                self.subTest(clean=clean, alive=alive),
                patch.object(proxy, 'Server') as factory,
                patch.object(proxy.signal, 'signal', side_effect=install) as signals,
                patch.object(proxy.threading, 'Thread') as thread,
            ):
                active = factory.return_value.__enter__.return_value
                active.finish_shutdown.return_value = clean
                thread.return_value.start.side_effect = lambda: installed[proxy.signal.SIGINT](0, None)
                thread.return_value.is_alive.return_value = alive
                with self.assertRaisesRegex(SystemExit, 'shutdown deadline exceeded'):
                    proxy.main([])
                thread.return_value.join.assert_called_once_with(timeout=1)
                self.assertEqual(signals.call_args_list[-1].args, (proxy.signal.SIGINT, 'old'))

    def test_listener_death_does_not_claim_requested_shutdown(self):
        with (
            patch.object(proxy, 'Server') as factory,
            patch.object(proxy.signal, 'signal') as signals,
            patch.object(proxy.threading, 'Thread') as thread,
        ):
            thread.return_value.is_alive.return_value = False
            with self.assertRaisesRegex(SystemExit, 'listener stopped unexpectedly'):
                proxy.main([])
            factory.return_value.__enter__.return_value.finish_shutdown.assert_not_called()
            self.assertEqual(signals.call_count, 4)

    def test_actual_handler_active_tunnel_closes_both_ends_and_releases_handler(self):
        active = server()
        entered, closed = threading.Event(), threading.Event()
        request, upstream = Mock(), Mock()
        request.recv.return_value = (
            b'CONNECT registry-1.docker.io:443 HTTP/1.1\r\nHost: registry-1.docker.io:443\r\n\r\n'
        )
        request.shutdown.side_effect = lambda _how: closed.set()
        upstream.shutdown.side_effect = lambda _how: closed.set()
        selector = MagicMock()

        def select(timeout):
            self.assertEqual(timeout, 30)
            entered.set()
            if not closed.wait(2):
                raise AssertionError('shutdown never reached active tunnel')
            raise OSError('synthetic closed selector')

        selector.select.side_effect = select
        active.finish_request = lambda req, addr: proxy.Handler(req, addr, active)
        active.shutdown_request = Mock()
        active.handle_error = Mock()
        with (
            patch.object(proxy, 'dial', return_value=upstream),
            patch.object(proxy.selectors, 'DefaultSelector') as factory,
        ):
            factory.return_value.__enter__.return_value = selector
            active.process_request(request, ('synthetic', 0))
            self.assertTrue(entered.wait(2))
            self.assertEqual(active._active_handlers, 1)
            self.assertEqual(active._connections, {request, upstream})
            start = time.monotonic()
            self.assertTrue(active.finish_shutdown())
            self.assertLess(time.monotonic() - start, 5)
        active.shutdown.assert_called_once_with()
        active.server_close.assert_called_once_with()
        self.assertEqual(active._active_handlers, 0)
        for connection in (request, upstream):
            connection.shutdown.assert_called_once_with(proxy.socket.SHUT_RDWR)
            self.assertGreaterEqual(connection.close.call_count, 1)
        active.handle_error.assert_not_called()
        self.assertFalse(active.track_connection(Mock()))
        late = Mock()
        active.process_request(late, ('synthetic', 1))
        active.shutdown_request.assert_any_call(late)
        self.assertEqual(active._active_handlers, 0)

    def test_real_process_term_and_int_with_active_fake_transport_exit_cleanly(self):
        code = r'''
import sys, threading
sys.path.insert(0, sys.argv[1])
import proxy
class Connection:
    def __init__(self, done): self.done = done
    def shutdown(self, _how): self.done.set()
    def close(self): self.done.set()
class NoListener(proxy.Server):
    def __init__(self, *_args):
        self._condition = threading.Condition()
        self._connections = set()
        self._active_handlers = 1
        self._stopping = False
        self.listener = threading.Event()
        self.transport = threading.Event()
        self.request = Connection(self.transport)
        self.upstream = Connection(self.transport)
        self._connections.update((self.request, self.upstream))
        def handler():
            if self.transport.wait(8):
                self.untrack_connection(self.upstream)
                self._handler_finished(self.request)
        threading.Thread(target=handler, daemon=True).start()
    def serve_forever(self, poll_interval=0.1):
        print('READY_WITH_ACTIVE_TRANSPORT', flush=True)
        self.listener.wait(8)
    def shutdown(self): self.listener.set()
    def server_close(self): pass
proxy.Server = NoListener
proxy.main([])
print('CLEAN', flush=True)
'''
        for sig in (proxy.signal.SIGTERM, proxy.signal.SIGINT):
            with self.subTest(signal=sig):
                child = subprocess.Popen(
                    [sys.executable, '-B', '-u', '-c', code, os.path.dirname(__file__)],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    env={'PATH': os.environ.get('PATH', ''), 'PYTHONDONTWRITEBYTECODE': '1'},
                )
                try:
                    readable, _, _ = select.select([child.stdout], [], [], 3)
                    self.assertTrue(readable, 'bounded child startup')
                    self.assertEqual(child.stdout.readline().strip(), 'READY_WITH_ACTIVE_TRANSPORT')
                    started = time.monotonic()
                    child.send_signal(sig)
                    stdout, stderr = child.communicate(timeout=5)
                    self.assertEqual(child.returncode, 0, stderr)
                    self.assertEqual(stdout.strip(), 'CLEAN')
                    self.assertEqual(stderr, '')
                    self.assertLess(time.monotonic() - started, 5)
                finally:
                    if child.poll() is None:
                        child.kill()
                        child.communicate(timeout=2)
                    child.stdout.close()
                    child.stderr.close()

    def test_exact_five_second_handler_deadline_returns_false(self):
        active = server()
        active._active_handlers = 1
        connection = Mock()
        active.track_connection(connection)
        self.assertEqual(active.shutdown_timeout, 5.0)
        with (
            patch.object(proxy.time, 'monotonic', side_effect=[100.0, 104.0, 105.0]),
            patch.object(active._condition, 'wait') as wait,
        ):
            self.assertFalse(active.finish_shutdown())
            wait.assert_called_once_with(1.0)
        connection.shutdown.assert_called_once_with(proxy.socket.SHUT_RDWR)
        connection.close.assert_called_once_with()

    def test_socket_shutdown_error_still_closes_and_thread_failure_releases_count(self):
        active = server()
        connection = Mock()
        connection.shutdown.side_effect = OSError('already closed')
        active.track_connection(connection)
        self.assertTrue(active.finish_shutdown())
        connection.close.assert_called_once_with()
        other = server()
        request = Mock()
        with patch.object(
            proxy.socketserver.ThreadingTCPServer,
            'process_request',
            side_effect=RuntimeError('thread start refused'),
        ):
            with self.assertRaisesRegex(RuntimeError, 'thread start refused'):
                other.process_request(request, ('synthetic', 0))
        self.assertEqual(other._active_handlers, 0)
        self.assertNotIn(request, other._connections)


if __name__ == '__main__':
    unittest.main()
