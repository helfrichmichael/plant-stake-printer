import unittest
import json
import tempfile
from pathlib import Path
import server

class TestServerBackend(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.orig_data_dir = server.DATA_DIR
        self.orig_config_file = server.CONFIG_FILE
        self.orig_history_file = server.HISTORY_FILE

        server.DATA_DIR = Path(self.temp_dir.name)
        server.CONFIG_FILE = server.DATA_DIR / 'config.json'
        server.HISTORY_FILE = server.DATA_DIR / 'print_history.json'

    def tearDown(self):
        server.DATA_DIR = self.orig_data_dir
        server.CONFIG_FILE = self.orig_config_file
        server.HISTORY_FILE = self.orig_history_file
        self.temp_dir.cleanup()

    def test_get_or_create_config_creates_default(self):
        config = server.get_or_create_config()
        self.assertIsNotNone(config)
        self.assertEqual(config.get('dataSourceType'), 'googleApi')
        self.assertEqual(config.get('organizationName'), "Mike's Carnivores")
        self.assertEqual(config.get('printerModel'), 'Thermal TX310')
        self.assertTrue(server.CONFIG_FILE.exists())

    def test_save_and_get_config(self):
        new_config = {'hostIp': '192.168.1.100', 'hostPort': 9100, 'labelWidth': 4.0}
        success = server.save_config(new_config)
        self.assertTrue(success)

        loaded = server.get_or_create_config()
        self.assertEqual(loaded['hostIp'], '192.168.1.100')

    def test_history_crud(self):
        entry = {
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

    def test_build_tspl_diagnostic_label(self):
        cmd = server.build_tspl_diagnostic_label(
            copies=1,
            label_w_inch=4.0,
            label_h_inch=1.0,
            media_type='mark',
            mark_h_inch=0.12,
            mark_offset_inch=0.00,
            print_method='transfer'
        )
        self.assertIn(b'SIZE 4.00, 1.00', cmd)
        self.assertIn(b'PRINT 1', cmd)
        self.assertIn(b'BLINE 0.12, 0.00', cmd)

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
            print_method='transfer'
        )
        self.assertIn(b'BITMAP 0,0,2,2,0,', cmd)
        self.assertIn(b'PRINT 1', cmd)

if __name__ == '__main__':
    unittest.main()
