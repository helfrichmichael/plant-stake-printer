#!/usr/bin/env python3
"""
Plant Stake Printer - Standalone Backend Server
Serves the Angular web application and provides API endpoints for:
  - /api/config: Shared configuration & label templates
  - /api/history: Print history log
  - /api/printers: Host OS & Network printer discovery
  - /api/print: Direct RAW TCP socket printing (TSPL / ZPL / Raster over Port 9100) and Host Spooler
  - /api/test-print: Diagnostic printer connectivity & alignment test
"""

import base64
import copy
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).parent.resolve()


def resolve_data_dir(base_dir: Path, env=None, platform: str = None, home_dir: Path = None) -> Path:
    """Resolve persistent data directory for config.json and print_history.json.

    Priority:
      1. Explicit DATA_DIR environment variable (Docker / custom setups)
      2. Local ./data directory next to server.py if it already exists (portable / dev setups)
      3. Standard OS user-data directory (survives replacing the app folder on desktop updates):
         - macOS:   ~/Library/Application Support/Plant Stake Printer
         - Windows: %APPDATA%/Plant Stake Printer
         - Linux:   $XDG_CONFIG_HOME/plant-stake-printer (fallback: ~/.config/plant-stake-printer)
    """
    env = os.environ if env is None else env
    platform = sys.platform if platform is None else platform

    explicit = (env.get('DATA_DIR') or '').strip()
    if explicit:
        return Path(explicit).expanduser()

    local_data = base_dir / 'data'
    if local_data.exists() and local_data.is_dir():
        return local_data

    try:
        home = Path.home() if home_dir is None else Path(home_dir)
    except RuntimeError:
        return base_dir

    if platform == 'darwin':
        return home / 'Library' / 'Application Support' / 'Plant Stake Printer'
    if platform.startswith('win'):
        appdata = (env.get('APPDATA') or '').strip()
        if appdata:
            return Path(appdata) / 'Plant Stake Printer'
        return home / 'AppData' / 'Roaming' / 'Plant Stake Printer'

    xdg = (env.get('XDG_CONFIG_HOME') or '').strip()
    if xdg:
        return Path(xdg).expanduser() / 'plant-stake-printer'
    return home / '.config' / 'plant-stake-printer'


DATA_DIR = resolve_data_dir(BASE_DIR)
DIST_DIR = BASE_DIR / 'dist' / 'plant-stake-printer' / 'browser'

CONFIG_FILE = DATA_DIR / 'config.json'
EXAMPLE_CONFIG = BASE_DIR / 'config.example.json'
HISTORY_FILE = DATA_DIR / 'print_history.json'
MAX_HISTORY_ITEMS = 50
MAX_REQUEST_BODY_BYTES = 10 * 1024 * 1024  # 10 MB

DEFAULT_CONFIG = {
    'organizationName': 'My Greenhouse',
    'printerModel': 'Thermal Label Printer',
    'dataSourceType': 'googleApi',
    'spreadsheetUrl': '',
    'spreadsheetId': '',
    'apiKey': '',
    'sheetName': 'Sheet1',
    'searchColumn': 'Name',
    'printerType': 'network',
    'hostIp': '192.168.1.100',
    'hostPort': 9100,
    'printerLanguage': 'tspl',
    'hostPrinterName': '',
    'labelWidth': 4.0,
    'labelHeight': 1.0,
    'dpi': 300,
    'gap': 0.12,
    'direction': 1,
    'darkness': 10,
    'speed': 4,
    'mediaType': 'mark',
    'printMethod': 'transfer',
    'markHeight': 0.12,
    'markOffset': 0.0,
    'postPrintAction': 'tear',
    'invertColors': True,
    'variableMappings': [
        {'variableName': 'PLANT_NAME', 'sheetColumn': 'Name', 'fallback': "Monstera Deliciosa 'Thai Constellation'"},
        {'variableName': 'URL', 'sheetColumn': 'URL', 'fallback': 'example.com'},
        {'variableName': 'DATE', 'sheetColumn': 'Date', 'fallback': 'Today'}
    ],
    'activeTemplateId': 'default_4x1',
    'templates': [
        {
            'id': 'default_4x1',
            'name': 'Default 4x1 Stake Label',
            'widthInches': 4.0,
            'heightInches': 1.0,
            'dpi': 300,
            'shape': 'stake',
            'stakeCutoffPercent': 72,
            'elements': [
                {
                    'id': 'brand_icon',
                    'type': 'icon',
                    'x': 3,
                    'y': 18,
                    'width': 16,
                    'height': 64,
                    'icon': 'eco',
                    'fontSize': 32,
                    'textAlign': 'center',
                    'rotation': 0,
                    'valueMode': 'static',
                    'staticValue': 'eco'
                },
                {
                    'id': 'plant_name_text',
                    'type': 'text',
                    'x': 22,
                    'y': 8,
                    'width': 49,
                    'height': 46,
                    'text': '{PLANT_NAME}',
                    'fontSize': 9,
                    'fontWeight': 'bold',
                    'textAlign': 'left',
                    'lineHeight': 1.1,
                    'autoWrap': True,
                    'valueMode': 'dynamic'
                },
                {
                    'id': 'website_text',
                    'type': 'text',
                    'x': 22,
                    'y': 58,
                    'width': 49,
                    'height': 26,
                    'text': '{URL}',
                    'fontSize': 8,
                    'fontWeight': 'bold',
                    'textAlign': 'left',
                    'lineHeight': 1.0,
                    'autoWrap': False,
                    'valueMode': 'dynamic'
                }
            ]
        },
        {
            'id': 'seedling_4x1',
            'name': 'Seedling 4x1 Stake Label',
            'widthInches': 4.0,
            'heightInches': 1.0,
            'dpi': 300,
            'shape': 'stake',
            'stakeCutoffPercent': 72,
            'elements': [
                {
                    'id': 'brand_icon',
                    'type': 'icon',
                    'x': 3,
                    'y': 18,
                    'width': 16,
                    'height': 64,
                    'icon': 'eco',
                    'fontSize': 32,
                    'textAlign': 'center',
                    'rotation': 0,
                    'valueMode': 'static',
                    'staticValue': 'eco'
                },
                {
                    'id': 'plant_name_text',
                    'type': 'text',
                    'x': 22,
                    'y': 5,
                    'width': 49,
                    'height': 38,
                    'text': '{PLANT_NAME}',
                    'fontSize': 8.5,
                    'fontWeight': 'bold',
                    'textAlign': 'left',
                    'lineHeight': 1.1,
                    'autoWrap': True,
                    'valueMode': 'dynamic'
                },
                {
                    'id': 'website_text',
                    'type': 'text',
                    'x': 22,
                    'y': 46,
                    'width': 49,
                    'height': 20,
                    'text': '{URL}',
                    'fontSize': 7.5,
                    'fontWeight': 'bold',
                    'textAlign': 'left',
                    'lineHeight': 1.0,
                    'autoWrap': False,
                    'valueMode': 'dynamic'
                },
                {
                    'id': 'planted_date_text',
                    'type': 'text',
                    'x': 22,
                    'y': 68,
                    'width': 49,
                    'height': 20,
                    'text': 'Planted: {DATE}',
                    'fontSize': 7.5,
                    'fontWeight': 'bold',
                    'textAlign': 'left',
                    'lineHeight': 1.0,
                    'autoWrap': False,
                    'valueMode': 'dynamic'
                }
            ]
        }
    ],
    'labelTemplate': {
        'id': 'default_4x1',
        'name': 'Default 4x1 Stake Label',
        'widthInches': 4.0,
        'heightInches': 1.0,
        'dpi': 300,
        'shape': 'stake',
        'stakeCutoffPercent': 72,
        'elements': [
            {
                'id': 'brand_icon',
                'type': 'icon',
                'x': 3,
                'y': 18,
                'width': 16,
                'height': 64,
                'icon': 'eco',
                'fontSize': 32,
                'textAlign': 'center',
                'rotation': 0,
                'valueMode': 'static',
                'staticValue': 'eco'
            },
            {
                'id': 'plant_name_text',
                'type': 'text',
                'x': 22,
                'y': 8,
                'width': 49,
                'height': 46,
                'text': '{PLANT_NAME}',
                'fontSize': 9,
                'fontWeight': 'bold',
                'textAlign': 'left',
                'lineHeight': 1.1,
                'autoWrap': True,
                'valueMode': 'dynamic'
            },
            {
                'id': 'website_text',
                'type': 'text',
                'x': 22,
                'y': 58,
                'width': 49,
                'height': 26,
                'text': '{URL}',
                'fontSize': 8,
                'fontWeight': 'bold',
                'textAlign': 'left',
                'lineHeight': 1.0,
                'autoWrap': False,
                'valueMode': 'dynamic'
            }
        ]
    }
}


def _atomic_write_json(target_path: Path, payload) -> bool:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode='w',
            encoding='utf-8',
            dir=str(target_path.parent),
            prefix=f'.{target_path.name}.',
            suffix='.tmp',
            delete=False
        ) as f:
            json.dump(payload, f, indent=2)
            tmp_path = Path(f.name)
        os.replace(tmp_path, target_path)
        return True
    except Exception as e:
        print(f'Error writing {target_path.name}: {e}', file=sys.stderr)
        if tmp_path and tmp_path.exists():
            try:
                tmp_path.unlink()
            except Exception:
                pass
        return False


def _pick_param(data: dict, config: dict, key: str, default):
    """Returns value from data if explicitly present and not None, else config, else default (preserves 0 / False)."""
    if key in data and data[key] is not None:
        return data[key]
    if key in config and config[key] is not None:
        return config[key]
    return default


def _sanitize_ascii_label_text(value: str, fallback: str = '') -> str:
    text = (value or fallback).replace('"', "'").replace('\r', ' ').replace('\n', ' ').strip()
    return text.encode('ascii', 'ignore').decode('ascii') or fallback


def get_allowed_cors_origins() -> set:
    env_val = os.environ.get('CORS_ORIGINS', '').strip()
    if env_val:
        return {o.strip().rstrip('/') for o in env_val.split(',') if o.strip()}
    return set()


def get_or_create_config():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not CONFIG_FILE.exists():
        legacy_config = BASE_DIR / 'config.json'
        if legacy_config.exists() and legacy_config.resolve() != CONFIG_FILE.resolve():
            try:
                shutil.copyfile(legacy_config, CONFIG_FILE)
            except Exception as e:
                print(f'Warning: Could not copy legacy config: {e}', file=sys.stderr)
        elif EXAMPLE_CONFIG.exists():
            try:
                shutil.copyfile(EXAMPLE_CONFIG, CONFIG_FILE)
            except Exception as e:
                print(f'Warning: Could not copy example config: {e}', file=sys.stderr)
        else:
            default_copy = copy.deepcopy(DEFAULT_CONFIG)
            save_config(default_copy)
            return default_copy
    try:
        with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
            if not isinstance(cfg, dict):
                return copy.deepcopy(DEFAULT_CONFIG)
            for k, v in DEFAULT_CONFIG.items():
                if k not in cfg:
                    cfg[k] = copy.deepcopy(v)
            return cfg
    except Exception as e:
        print(f'Error reading config.json: {e}', file=sys.stderr)
        return copy.deepcopy(DEFAULT_CONFIG)


def save_config(config_data):
    if not isinstance(config_data, dict) or not config_data:
        return False
    return _atomic_write_json(CONFIG_FILE, config_data)


def get_history():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not HISTORY_FILE.exists():
        legacy_history = BASE_DIR / 'print_history.json'
        if legacy_history.exists() and legacy_history.resolve() != HISTORY_FILE.resolve():
            try:
                shutil.copyfile(legacy_history, HISTORY_FILE)
            except Exception as e:
                print(f'Warning: Could not copy legacy print_history.json: {e}', file=sys.stderr)
        else:
            return []
    try:
        with open(HISTORY_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except Exception as e:
        print(f'Error reading print_history.json: {e}', file=sys.stderr)
        return []


def add_history_entry(entry):
    if not isinstance(entry, dict):
        return False
    history = get_history()
    entry_id = entry.get('id')
    if entry_id is not None:
        history = [h for h in history if h.get('id') != entry_id]
    history.insert(0, entry)
    history = history[:MAX_HISTORY_ITEMS]
    return _atomic_write_json(HISTORY_FILE, history)


def clear_history():
    return _atomic_write_json(HISTORY_FILE, [])


def get_host_printers():
    printers = []
    platform = sys.platform
    if platform.startswith('darwin') or platform.startswith('linux'):
        try:
            output = subprocess.check_output(['lpstat', '-p'], stderr=subprocess.DEVNULL, timeout=2).decode('utf-8')
            for line in output.splitlines():
                if line.startswith('printer '):
                    parts = line.split()
                    if len(parts) >= 2:
                        pname = parts[1]
                        printers.append({'id': pname, 'name': pname, 'type': 'cups'})
        except Exception:
            pass

        if not printers:
            try:
                output = subprocess.check_output(['lpstat', '-a'], stderr=subprocess.DEVNULL, timeout=2).decode('utf-8')
                for line in output.splitlines():
                    parts = line.split()
                    if parts:
                        pname = parts[0]
                        printers.append({'id': pname, 'name': pname, 'type': 'cups'})
            except Exception:
                pass
    elif platform.startswith('win'):
        try:
            cmd = 'Get-Printer | Select-Object -ExpandProperty Name'
            output = subprocess.check_output(['powershell', '-NoProfile', '-Command', cmd], stderr=subprocess.DEVNULL, timeout=3).decode('utf-8')
            for line in output.splitlines():
                pname = line.strip()
                if pname:
                    printers.append({'id': pname, 'name': pname, 'type': 'windows'})
        except Exception:
            pass
    return printers


def build_tspl_raster_job(
    bitmap_bytes,
    width_bytes,
    height_dots,
    copies=1,
    label_w_inch=4.0,
    label_h_inch=1.0,
    media_type='mark',
    mark_h_inch=0.12,
    mark_offset_inch=0.0,
    gap_inch=0.12,
    gap_offset_inch=0.0,
    print_method='transfer',
    post_print_action='tear',
    direction=1,
    darkness=10,
    speed=4,
    invert_raster=True
):
    if media_type == 'mark':
        sensor_cmd = f'BLINE {mark_h_inch:.2f}, {mark_offset_inch:.2f}\n'
    elif media_type == 'continuous':
        sensor_cmd = 'GAP 0, 0\n'
    else:
        sensor_cmd = f'GAP {gap_inch:.2f}, {gap_offset_inch:.2f}\n'

    ribbon_cmd = 'SET RIBBON ON\n' if print_method == 'transfer' else 'SET RIBBON OFF\n'
    if post_print_action == 'tear':
        action_cmd = 'SET TEAR ON\n'
    elif post_print_action == 'peel':
        action_cmd = 'SET PEEL ON\n'
    elif post_print_action == 'cut':
        action_cmd = 'SET CUTTER 1\n'
    else:
        action_cmd = ''

    # Process raster inversion if needed
    if invert_raster:
        bitmap_bytes = bytes(b ^ 0xFF for b in bitmap_bytes)

    header = (
        f'SIZE {label_w_inch:.2f}, {label_h_inch:.2f}\n'
        f'{sensor_cmd}'
        f'{ribbon_cmd}'
        f'{action_cmd}'
        f'SPEED {speed}\n'
        f'DENSITY {darkness}\n'
        f'DIRECTION {direction}\n'
        f'OFFSET 0\n'
        f'CLS\n'
        f'BITMAP 0,0,{width_bytes},{height_dots},0,'
    ).encode('ascii')
    footer = f'\nPRINT {copies},1\n'.encode('ascii')
    return header + bitmap_bytes + footer


def build_tspl_diagnostic_label(
    copies=1,
    label_w_inch=4.0,
    label_h_inch=1.0,
    media_type='mark',
    mark_h_inch=0.12,
    mark_offset_inch=0.0,
    print_method='transfer',
    dpi=300,
    printer_model='Thermal Label Printer',
    org_name='Plant Stake Printer'
):
    if media_type == 'mark':
        sensor_cmd = f'BLINE {mark_h_inch:.2f}, {mark_offset_inch:.2f}\n'
        sensor_label = 'BLINE'
    elif media_type == 'continuous':
        sensor_cmd = 'GAP 0, 0\n'
        sensor_label = 'CONTINUOUS'
    else:
        sensor_cmd = 'GAP 0.12, 0\n'
        sensor_label = 'GAP'

    ribbon_cmd = 'SET RIBBON ON\n' if print_method == 'transfer' else 'SET RIBBON OFF\n'
    method_label = 'Thermal Transfer' if print_method == 'transfer' else 'Direct Thermal'
    w_dots = max(100, int(round(label_w_inch * dpi)))
    h_dots = max(80, int(round(label_h_inch * dpi)))
    safe_org = _sanitize_ascii_label_text(org_name, 'PLANT STAKE PRINTER').upper()[:28]
    safe_model = _sanitize_ascii_label_text(printer_model, 'Thermal Printer')[:24]

    cmd = (
        f'SIZE {label_w_inch:.2f}, {label_h_inch:.2f}\n'
        f'{sensor_cmd}'
        f'{ribbon_cmd}'
        'SET TEAR ON\n'
        'OFFSET 0\n'
        'DIRECTION 1\n'
        'CLS\n'
        f'BOX 10,10,{max(20, w_dots - 10)},{max(20, h_dots - 10)},3\n'
        f'TEXT 40,35,"3",0,1,1,"{safe_org}"\n'
        f'TEXT 40,95,"2",0,1,1,"{safe_model} Diagnostic ({sensor_label} OK)"\n'
        f'TEXT 40,145,"1",0,1,1,"Size: {label_w_inch:.2f} x {label_h_inch:.2f} in | {dpi} DPI | {method_label}"\n'
        'TEXT 40,195,"1",0,1,1,"Status: Connected & Ready"\n'
        f'PRINT {copies},1\n'
    )
    return cmd.encode('ascii', errors='ignore')


def build_zpl_diagnostic_label(
    copies=1,
    label_w_inch=4.0,
    label_h_inch=1.0,
    dpi=300,
    printer_model='ZPL Label Printer',
    org_name='Plant Stake Printer'
):
    w_dots = max(100, int(round(label_w_inch * dpi)))
    h_dots = max(80, int(round(label_h_inch * dpi)))
    safe_org = _sanitize_ascii_label_text(org_name, 'PLANT STAKE PRINTER').replace('^', '').replace('~', '')[:28]
    safe_model = _sanitize_ascii_label_text(printer_model, 'ZPL Printer').replace('^', '').replace('~', '')[:24]

    cmd = (
        '^XA\n'
        f'^PW{w_dots}\n'
        f'^LL{h_dots}\n'
        f'^FO10,10^GB{max(20, w_dots - 20)},{max(20, h_dots - 20)},3^FS\n'
        f'^FO40,35^A0N,36,36^FD{safe_org}^FS\n'
        f'^FO40,95^A0N,26,26^FD{safe_model} ZPL Diagnostic^FS\n'
        f'^FO40,145^A0N,22,22^FDSize: {label_w_inch:.2f} x {label_h_inch:.2f} in | {dpi} DPI | Ready^FS\n'
        f'^PQ{copies}\n'
        '^XZ\n'
    )
    return cmd.encode('ascii', errors='ignore')


def build_zpl_raster_job(bitmap_hex, total_bytes, bytes_per_row, copies=1, width_dots=1200, height_dots=300):
    cmd = (
        '^XA\n'
        f'^PW{width_dots}\n'
        f'^LL{height_dots}\n'
        f'^FO0,0^GFA,{total_bytes},{total_bytes},{bytes_per_row},{bitmap_hex}^FS\n'
        f'^PQ{copies}\n'
        '^XZ\n'
    )
    return cmd.encode('ascii')


def send_raw_tcp_print(ip, port, data_bytes, timeout=5.0):
    try:
        port_int = int(port)
        if not (1 <= port_int <= 65535):
            return False, f'Invalid printer port: {port}'
        with socket.create_connection((str(ip).strip(), port_int), timeout=timeout) as s:
            s.sendall(data_bytes)
        return True, f'Sent {len(data_bytes)} bytes to {ip}:{port_int}'
    except socket.timeout:
        return False, f'Connection to network printer {ip}:{port} timed out after {timeout}s'
    except ConnectionRefusedError:
        return False, f'Connection refused by printer at {ip}:{port}. Is port {port} open?'
    except Exception as e:
        return False, f'Network print error to {ip}:{port}: {str(e)}'


def _send_windows_raw_print(printer_name: str, data_bytes: bytes):
    """Send raw binary bytes directly to a Windows printer via winspool.drv (avoids shell injection & GDI mangling)."""
    import ctypes
    from ctypes import wintypes

    class DOC_INFO_1W(ctypes.Structure):
        _fields_ = [
            ('pDocName', wintypes.LPWSTR),
            ('pOutputFile', wintypes.LPWSTR),
            ('pDatatype', wintypes.LPWSTR),
        ]

    winspool = ctypes.WinDLL('winspool.drv', use_last_error=True)

    target_name = printer_name
    if not target_name:
        size = wintypes.DWORD(0)
        winspool.GetDefaultPrinterW(None, ctypes.byref(size))
        if size.value > 0:
            buf = ctypes.create_unicode_buffer(size.value)
            if winspool.GetDefaultPrinterW(buf, ctypes.byref(size)):
                target_name = buf.value
    if not target_name:
        return False, 'No Windows printer selected and no default system printer found.'

    handle = wintypes.HANDLE()
    if not winspool.OpenPrinterW(target_name, ctypes.byref(handle), None):
        return False, f"Could not open Windows printer '{target_name}' (error {ctypes.get_last_error()})"

    try:
        doc_info = DOC_INFO_1W('Plant Stake Label', None, 'RAW')
        job_id = winspool.StartDocPrinterW(handle, 1, ctypes.byref(doc_info))
        if job_id == 0:
            return False, f"StartDocPrinter failed for '{target_name}' (error {ctypes.get_last_error()})"
        try:
            if not winspool.StartPagePrinter(handle):
                return False, f"StartPagePrinter failed for '{target_name}' (error {ctypes.get_last_error()})"
            try:
                written = wintypes.DWORD(0)
                if not winspool.WritePrinter(handle, data_bytes, len(data_bytes), ctypes.byref(written)):
                    return False, f"WritePrinter failed for '{target_name}' (error {ctypes.get_last_error()})"
            finally:
                winspool.EndPagePrinter(handle)
        finally:
            winspool.EndDocPrinter(handle)
        return True, f"Sent {len(data_bytes)} raw bytes to Windows printer '{target_name}'"
    finally:
        winspool.ClosePrinter(handle)


def send_host_spooler_print(printer_name, data_bytes):
    platform = sys.platform
    printer_name = (printer_name or '').strip()

    if printer_name.startswith('-'):
        return False, f"Invalid printer name: '{printer_name}'"

    if platform.startswith('win'):
        try:
            return _send_windows_raw_print(printer_name, data_bytes)
        except Exception as e:
            return False, f'Windows print spooler error: {str(e)}'

    with tempfile.NamedTemporaryFile(delete=False, suffix='.prn') as f:
        f.write(data_bytes)
        temp_path = f.name
    try:
        if platform.startswith('darwin') or platform.startswith('linux'):
            cmd = ['lpr', '-P', printer_name, '-l', '--', temp_path] if printer_name else ['lpr', '-l', '--', temp_path]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
            if res.returncode != 0:
                cmd_lp = ['lp', '-d', printer_name, '-o', 'raw', '--', temp_path] if printer_name else ['lp', '-o', 'raw', '--', temp_path]
                res_lp = subprocess.run(cmd_lp, capture_output=True, text=True, timeout=5)
                if res_lp.returncode != 0:
                    return False, f'CUPS print error: {res.stderr or res_lp.stderr}'
            return True, f"Sent job to host printer '{printer_name or 'default'}'"
        else:
            return False, f'Unsupported OS platform: {platform}'
    except Exception as e:
        return False, f'Host print spooler error: {str(e)}'
    finally:
        try:
            os.unlink(temp_path)
        except Exception:
            pass


class AppHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        # Never fall back to BASE_DIR to avoid exposing server.py, config.json, or .git/
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)

    def _send_json(self, status_code: int, payload, no_cache: bool = False):
        self.send_response(status_code)
        self.send_header('Content-Type', 'application/json')
        if no_cache:
            self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode('utf-8'))

    def end_headers(self):
        origin = (self.headers.get('Origin') or '').rstrip('/')
        allowed = get_allowed_cors_origins()
        if origin and origin in allowed:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        path_only = self.path.split('?')[0]

        if path_only == '/api/config':
            self._send_json(200, get_or_create_config(), no_cache=True)
            return

        if path_only == '/api/history':
            self._send_json(200, get_history(), no_cache=True)
            return

        if path_only == '/api/printers':
            self._send_json(200, {'printers': get_host_printers()}, no_cache=True)
            return

        if path_only.startswith('/api/'):
            self._send_json(404, {'success': False, 'error': 'API endpoint not found'})
            return

        if not DIST_DIR.exists():
            self.send_response(503)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.end_headers()
            self.wfile.write(
                b'Plant Stake Printer frontend bundle is not built yet.\n'
                b'Run "npm install && npm run build" and restart server.py.\n'
            )
            return

        try:
            rel_path = path_only.lstrip('/')
            resolved = (DIST_DIR / rel_path).resolve()
            is_inside_dist = resolved == DIST_DIR.resolve() or DIST_DIR.resolve() in resolved.parents
        except Exception:
            is_inside_dist = False
            resolved = None

        if not is_inside_dist:
            self.send_response(403)
            self.end_headers()
            return

        if not resolved.exists() or not resolved.is_file():
            index_path = DIST_DIR / 'index.html'
            if index_path.exists():
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.end_headers()
                with open(index_path, 'rb') as f:
                    self.wfile.write(f.read())
                return

        super().do_GET()

    def _read_json_body(self):
        raw_len = self.headers.get('Content-Length', '0')
        try:
            content_length = int(raw_len)
        except ValueError:
            return None, 'Invalid Content-Length header'

        if content_length < 0 or content_length > MAX_REQUEST_BODY_BYTES:
            return None, f'Request body exceeds limit ({MAX_REQUEST_BODY_BYTES} bytes)'

        if content_length == 0:
            return {}, None

        body_bytes = self.rfile.read(content_length)
        try:
            parsed = json.loads(body_bytes.decode('utf-8'))
            if not isinstance(parsed, dict):
                return None, 'Request body must be a JSON object'
            return parsed, None
        except Exception:
            return None, 'Malformed JSON payload'

    def do_POST(self):
        path_only = self.path.split('?')[0]
        data, err = self._read_json_body()
        if err is not None:
            self._send_json(400, {'success': False, 'error': err})
            return

        if path_only == '/api/config':
            if not data:
                self._send_json(400, {'success': False, 'error': 'Configuration payload cannot be empty'})
                return
            if save_config(data):
                self._send_json(200, {'success': True})
            else:
                self._send_json(500, {'success': False, 'error': 'Write failed'})
            return

        if path_only == '/api/history':
            if not data:
                self._send_json(400, {'success': False, 'error': 'History entry cannot be empty'})
                return
            if add_history_entry(data):
                self._send_json(200, {'success': True})
            else:
                self._send_json(500, {'success': False, 'error': 'Write failed'})
            return

        if path_only == '/api/test-print':
            config = get_or_create_config()
            try:
                target_ip = _pick_param(data, config, 'hostIp', '192.168.1.100')
                target_port = int(_pick_param(data, config, 'hostPort', 9100))
                printer_type = _pick_param(data, config, 'printerType', 'network')
                printer_lang = str(_pick_param(data, config, 'printerLanguage', 'tspl')).lower()
                copies = max(1, min(999, int(_pick_param(data, config, 'copies', 1))))
                label_w = float(_pick_param(data, config, 'labelWidth', 4.0))
                label_h = float(_pick_param(data, config, 'labelHeight', 1.0))
                dpi = int(_pick_param(data, config, 'dpi', 300))
                media_type = _pick_param(data, config, 'mediaType', 'mark')
                mark_h = float(_pick_param(data, config, 'markHeight', 0.12))
                mark_offset = float(_pick_param(data, config, 'markOffset', 0.0))
                print_method = _pick_param(data, config, 'printMethod', 'transfer')
                printer_model = _pick_param(data, config, 'printerModel', 'Thermal Label Printer')
                org_name = _pick_param(data, config, 'organizationName', 'Plant Stake Printer')
            except (TypeError, ValueError) as e:
                self._send_json(400, {'success': False, 'error': f'Invalid test print parameter: {e}'})
                return

            if printer_type == 'browser':
                self._send_json(200, {'success': True, 'message': 'Browser print selected'})
                return

            if printer_lang == 'zpl':
                diag_data = build_zpl_diagnostic_label(
                    copies=copies,
                    label_w_inch=label_w,
                    label_h_inch=label_h,
                    dpi=dpi,
                    printer_model=printer_model,
                    org_name=org_name
                )
            else:
                diag_data = build_tspl_diagnostic_label(
                    copies=copies,
                    label_w_inch=label_w,
                    label_h_inch=label_h,
                    media_type=media_type,
                    mark_h_inch=mark_h,
                    mark_offset_inch=mark_offset,
                    print_method=print_method,
                    dpi=dpi,
                    printer_model=printer_model,
                    org_name=org_name
                )

            if printer_type == 'network':
                ok, msg = send_raw_tcp_print(target_ip, target_port, diag_data, timeout=4.0)
                self._send_json(200 if ok else 500, {'success': ok, 'message': msg})
                return
            elif printer_type == 'host':
                printer_name = _pick_param(data, config, 'hostPrinterName', '')
                ok, msg = send_host_spooler_print(printer_name, diag_data)
                self._send_json(200 if ok else 500, {'success': ok, 'message': msg})
                return
            else:
                self._send_json(400, {'success': False, 'error': f'Unsupported printerType: {printer_type}'})
                return

        if path_only == '/api/print':
            config = get_or_create_config()
            try:
                printer_type = _pick_param(data, config, 'printerType', 'network')
                target_ip = _pick_param(data, config, 'hostIp', '192.168.1.100')
                target_port = int(_pick_param(data, config, 'hostPort', 9100))
                printer_lang = str(_pick_param(data, config, 'printerLanguage', 'tspl')).lower()
                copies = max(1, min(999, int(_pick_param(data, config, 'copies', 1))))
                label_w = float(_pick_param(data, config, 'labelWidth', 4.0))
                label_h = float(_pick_param(data, config, 'labelHeight', 1.0))
                dpi = int(_pick_param(data, config, 'dpi', 300))
                gap = float(_pick_param(data, config, 'gap', 0.12))
                direction = int(_pick_param(data, config, 'direction', 1))
                darkness = int(_pick_param(data, config, 'darkness', 10))
                speed = int(_pick_param(data, config, 'speed', 4))
                media_type = _pick_param(data, config, 'mediaType', 'mark')
                mark_h = float(_pick_param(data, config, 'markHeight', 0.12))
                mark_offset = float(_pick_param(data, config, 'markOffset', 0.0))
                print_method = _pick_param(data, config, 'printMethod', 'transfer')
                post_print_action = _pick_param(data, config, 'postPrintAction', 'tear')
                invert_raster = bool(_pick_param(data, config, 'invertColors', True))
            except (TypeError, ValueError) as e:
                self._send_json(400, {'success': False, 'error': f'Invalid print parameter: {e}'})
                return

            raw_bitmap_b64 = data.get('bitmapBase64')
            raw_command_str = data.get('rawCommands')

            if raw_bitmap_b64:
                try:
                    bitmap_bytes = base64.b64decode(raw_bitmap_b64)
                    width_bytes = int(data.get('widthBytes', 150))
                    height_dots = int(data.get('heightDots', 300))

                    if printer_lang == 'zpl':
                        hex_str = bitmap_bytes.hex().upper()
                        print_payload = build_zpl_raster_job(
                            hex_str,
                            len(bitmap_bytes),
                            width_bytes,
                            copies,
                            width_dots=width_bytes * 8,
                            height_dots=height_dots
                        )
                    else:
                        print_payload = build_tspl_raster_job(
                            bitmap_bytes=bitmap_bytes,
                            width_bytes=width_bytes,
                            height_dots=height_dots,
                            copies=copies,
                            label_w_inch=label_w,
                            label_h_inch=label_h,
                            media_type=media_type,
                            mark_h_inch=mark_h,
                            mark_offset_inch=mark_offset,
                            gap_inch=gap,
                            print_method=print_method,
                            post_print_action=post_print_action,
                            direction=direction,
                            darkness=darkness,
                            speed=speed,
                            invert_raster=invert_raster
                        )
                except Exception as e:
                    self._send_json(400, {'success': False, 'error': f'Invalid bitmap payload: {e}'})
                    return
            elif raw_command_str:
                print_payload = str(raw_command_str).encode('utf-8')
            else:
                if printer_lang == 'zpl':
                    print_payload = build_zpl_diagnostic_label(
                        copies=copies,
                        label_w_inch=label_w,
                        label_h_inch=label_h,
                        dpi=dpi
                    )
                else:
                    print_payload = build_tspl_diagnostic_label(
                        copies=copies,
                        label_w_inch=label_w,
                        label_h_inch=label_h,
                        media_type=media_type,
                        mark_h_inch=mark_h,
                        mark_offset_inch=mark_offset,
                        print_method=print_method,
                        dpi=dpi
                    )

            if printer_type == 'network':
                ok, msg = send_raw_tcp_print(target_ip, target_port, print_payload, timeout=5.0)
                self._send_json(200 if ok else 500, {'success': ok, 'message': msg})
                return
            elif printer_type == 'host':
                printer_name = _pick_param(data, config, 'hostPrinterName', '')
                ok, msg = send_host_spooler_print(printer_name, print_payload)
                self._send_json(200 if ok else 500, {'success': ok, 'message': msg})
                return
            elif printer_type == 'browser':
                self._send_json(200, {'success': True, 'message': 'Ready for browser print'})
                return
            else:
                self._send_json(400, {'success': False, 'error': f'Unsupported printerType: {printer_type}'})
                return

        self._send_json(404, {'success': False, 'error': 'Not found'})

    def do_DELETE(self):
        path_only = self.path.split('?')[0]
        if path_only == '/api/history':
            if clear_history():
                self._send_json(200, {'success': True})
            else:
                self._send_json(500, {'success': False, 'error': 'Clear failed'})
            return

        self._send_json(404, {'success': False, 'error': 'Not found'})


def run_server(port=4200):
    get_or_create_config()
    httpd = ThreadingHTTPServer(('', port), AppHandler)
    print(f'🌿 Plant Stake Printer server running at http://localhost:{port}')
    print(f'📁 Serving data from: {DATA_DIR}')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\n🛑 Server stopped.')
        httpd.server_close()


if __name__ == '__main__':
    port = 4200
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    run_server(port)
