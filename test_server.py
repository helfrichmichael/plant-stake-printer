import io
import json
import tempfile
import unittest
from email.message import Message
from pathlib import Path
import server


class TestServerBackend(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.orig_base_dir = server.BASE_DIR
        self.orig_data_dir = server.DATA_DIR
        self.orig_config_file = server.CONFIG_FILE
        self.orig_history_file = server.HISTORY_FILE
        self.orig_example_config = server.EXAMPLE_CONFIG

        # Isolate BASE_DIR so local developer config.json never pollutes tests
        server.BASE_DIR = Path(self.temp_dir.name)
        server.DATA_DIR = Path(self.temp_dir.name) / 'data'
        server.CONFIG_FILE = server.DATA_DIR / 'config.json'
        server.HISTORY_FILE = server.DATA_DIR / 'print_history.json'
        server.EXAMPLE_CONFIG = self.orig_example_config

    def tearDown(self):
        server.BASE_DIR = self.orig_base_dir
        server.DATA_DIR = self.orig_data_dir
        server.CONFIG_FILE = self.orig_config_file
        server.HISTORY_FILE = self.orig_history_file
        server.EXAMPLE_CONFIG = self.orig_example_config
        self.temp_dir.cleanup()

    def test_get_or_create_config_creates_default(self):
        config = server.get_or_create_config()
        self.assertIsNotNone(config)
        self.assertEqual(config.get('dataSourceType'), 'googleApi')
        self.assertEqual(config.get('organizationName'), 'My Greenhouse')
        self.assertEqual(config.get('printerModel'), 'Thermal Label Printer')
        self.assertTrue(server.CONFIG_FILE.exists())

    def test_save_and_get_config(self):
        new_config = {'hostIp': '192.168.1.100', 'hostPort': 9100, 'labelWidth': 4.0}
        success = server.save_config(new_config)
        self.assertTrue(success)

        loaded = server.get_or_create_config()
        self.assertEqual(loaded['hostIp'], '192.168.1.100')

    def test_save_config_rejects_empty_or_invalid(self):
        self.assertFalse(server.save_config({}))
        self.assertFalse(server.save_config(None))

    def test_history_crud(self):
        entry = {
            'id': 'hist-1',
            'timestamp': '2026-09-02T12:00:00Z',
            'plantName': 'Sarracenia Flava',
            'copies': 2
        }
        added = server.add_history_entry(entry)
        self.assertTrue(added)

        history = server.get_history()
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0]['plantName'], 'Sarracenia Flava')

        cleared = server.clear_history()
        self.assertTrue(cleared)
        self.assertEqual(len(server.get_history()), 0)

    def test_pick_param_preserves_zero_and_false(self):
        cfg = {'direction': 1, 'invertColors': True, 'markOffset': 0.12}
        self.assertEqual(server._pick_param({'direction': 0}, cfg, 'direction', 1), 0)
        self.assertEqual(server._pick_param({'invertColors': False}, cfg, 'invertColors', True), False)
        self.assertEqual(server._pick_param({'markOffset': 0.0}, cfg, 'markOffset', 0.12), 0.0)
        self.assertEqual(server._pick_param({}, cfg, 'direction', 1), 1)

    def test_build_tspl_diagnostic_label(self):
        cmd = server.build_tspl_diagnostic_label(
            copies=1,
            label_w_inch=4.0,
            label_h_inch=1.0,
            media_type='mark',
            mark_h_inch=0.12,
            mark_offset_inch=0.00,
            print_method='transfer',
            dpi=300,
            printer_model='TSC TX310',
            org_name='My Greenhouse'
        )
        self.assertIn(b'SIZE 4.00, 1.00', cmd)
        self.assertIn(b'PRINT 1,1', cmd)
        self.assertIn(b'BLINE 0.12, 0.00', cmd)
        self.assertIn(b'MY GREENHOUSE', cmd)

    def test_build_zpl_diagnostic_label(self):
        cmd = server.build_zpl_diagnostic_label(
            copies=2,
            label_w_inch=4.0,
            label_h_inch=1.0,
            dpi=300,
            printer_model='Zebra ZD420',
            org_name='My Greenhouse'
        )
        self.assertIn(b'^XA', cmd)
        self.assertIn(b'^PW1200', cmd)
        self.assertIn(b'^LL300', cmd)
        self.assertIn(b'^PQ2', cmd)
        self.assertIn(b'^XZ', cmd)

    def test_build_tspl_raster_job(self):
        # 16 dots width (2 bytes), 2 dots height
        raw_bytes = bytes([0xFF, 0x00, 0x00, 0xFF])
        cmd = server.build_tspl_raster_job(
            bitmap_bytes=raw_bytes,
            width_bytes=2,
            height_dots=2,
            copies=1,
            label_w_inch=4.0,
            label_h_inch=1.0,
            media_type='mark',
            mark_h_inch=0.12,
            mark_offset_inch=0.00,
            print_method='transfer',
            direction=0
        )
        self.assertIn(b'BITMAP 0,0,2,2,0,', cmd)
        self.assertIn(b'DIRECTION 0', cmd)
        self.assertIn(b'PRINT 1,1', cmd)

    def test_rejects_flag_injection_printer_name(self):
        ok, msg = server.send_host_spooler_print('-o evil', b'TEST')
        self.assertFalse(ok)
        self.assertIn('Invalid printer name', msg)

    def _invoke_handler(self, method: str, path: str, body: bytes = b'', headers: dict | None = None):
        handler = server.AppHandler.__new__(server.AppHandler)
        handler.path = path
        handler.command = method
        handler.request_version = 'HTTP/1.1'
        handler.rfile = io.BytesIO(body)
        handler.wfile = io.BytesIO()
        handler.headers = Message()
        if body:
            handler.headers['Content-Length'] = str(len(body))
        for k, v in (headers or {}).items():
            handler.headers[k] = v

        captured = {'status': None, 'headers': {}}

        handler._headers_buffer = []
        handler.flush_headers = lambda: None

        def send_response(code, message=None):
            captured['status'] = code

        def send_header(keyword, value):
            captured['headers'][keyword] = value

        handler.send_response = send_response
        handler.send_header = send_header

        if method == 'GET':
            handler.do_GET()
        elif method == 'POST':
            handler.do_POST()
        elif method == 'DELETE':
            handler.do_DELETE()

        return captured['status'], captured['headers'], handler.wfile.getvalue()

    def test_http_rejects_malformed_json_and_blocks_wildcard_cors(self):
        status, headers, _ = self._invoke_handler(
            'GET',
            '/api/config',
            headers={'Origin': 'https://evil.example'}
        )
        self.assertEqual(status, 200)
        self.assertNotIn('Access-Control-Allow-Origin', headers)

        status2, _, body2 = self._invoke_handler(
            'POST',
            '/api/config',
            body=b'{not-valid-json',
            headers={'Content-Type': 'application/json'}
        )
        self.assertEqual(status2, 400)
        parsed = json.loads(body2.decode('utf-8'))
        self.assertFalse(parsed['success'])

    def test_resolve_data_dir_priority_and_os_defaults(self):
        base = Path(self.temp_dir.name) / 'app'
        base.mkdir()
        fake_home = Path(self.temp_dir.name) / 'home'

        # 1. Explicit DATA_DIR always wins
        self.assertEqual(
            server.resolve_data_dir(base, env={'DATA_DIR': '/app/data'}, platform='darwin', home_dir=fake_home),
            Path('/app/data')
        )

        # 2. OS user-data directories when no DATA_DIR and no ./data folder exist
        self.assertEqual(
            server.resolve_data_dir(base, env={}, platform='darwin', home_dir=fake_home),
            fake_home / 'Library' / 'Application Support' / 'Plant Stake Printer'
        )
        self.assertEqual(
            server.resolve_data_dir(base, env={'APPDATA': '/Users/me/AppData/Roaming'}, platform='win32', home_dir=fake_home),
            Path('/Users/me/AppData/Roaming') / 'Plant Stake Printer'
        )
        self.assertEqual(
            server.resolve_data_dir(base, env={}, platform='win32', home_dir=fake_home),
            fake_home / 'AppData' / 'Roaming' / 'Plant Stake Printer'
        )
        self.assertEqual(
            server.resolve_data_dir(base, env={'XDG_CONFIG_HOME': '/tmp/xdg'}, platform='linux', home_dir=fake_home),
            Path('/tmp/xdg') / 'plant-stake-printer'
        )
        self.assertEqual(
            server.resolve_data_dir(base, env={}, platform='linux', home_dir=fake_home),
            fake_home / '.config' / 'plant-stake-printer'
        )

        # 3. Existing local ./data folder takes precedence over OS default
        local_data = base / 'data'
        local_data.mkdir()
        self.assertEqual(
            server.resolve_data_dir(base, env={}, platform='darwin', home_dir=fake_home),
            local_data
        )

    def test_existing_config_is_preserved_and_backfilled(self):
        server.DATA_DIR.mkdir(parents=True, exist_ok=True)
        with open(server.CONFIG_FILE, 'w', encoding='utf-8') as f:
            json.dump({'organizationName': 'Custom Nursery', 'hostIp': '10.0.0.55'}, f)

        loaded = server.get_or_create_config()
        self.assertEqual(loaded['organizationName'], 'Custom Nursery')
        self.assertEqual(loaded['hostIp'], '10.0.0.55')
        # Missing keys from DEFAULT_CONFIG are filled in without overwriting user values
        self.assertEqual(loaded['hostPort'], 9100)

    def test_migrates_legacy_config_and_history_from_base_dir(self):
        legacy_cfg = server.BASE_DIR / 'config.json'
        legacy_hist = server.BASE_DIR / 'print_history.json'
        with open(legacy_cfg, 'w', encoding='utf-8') as f:
            json.dump({'organizationName': 'Legacy Greenhouse', 'hostIp': '10.0.0.31'}, f)
        with open(legacy_hist, 'w', encoding='utf-8') as f:
            json.dump([{'id': 'legacy-1', 'plantName': 'Nepenthes veitchii', 'copies': 1}], f)

        loaded_cfg = server.get_or_create_config()
        loaded_hist = server.get_history()

        self.assertEqual(loaded_cfg['organizationName'], 'Legacy Greenhouse')
        self.assertEqual(loaded_cfg['hostIp'], '10.0.0.31')
        self.assertTrue(server.CONFIG_FILE.exists())
        self.assertEqual(len(loaded_hist), 1)
        self.assertEqual(loaded_hist[0]['plantName'], 'Nepenthes veitchii')
        self.assertTrue(server.HISTORY_FILE.exists())


if __name__ == '__main__':
    unittest.main()
