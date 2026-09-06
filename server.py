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

import os
import sys
import json
import shutil
import socket
import subprocess
import base64
import tempfile
from http.server import SimpleHTTPRequestHandler, HTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).parent.resolve()
DATA_DIR = Path(os.environ.get('DATA_DIR', BASE_DIR / 'data' if (BASE_DIR / 'data').exists() else BASE_DIR))
DIST_DIR = BASE_DIR / 'dist' / 'plant-stake-printer' / 'browser'

CONFIG_FILE = DATA_DIR / 'config.json'
EXAMPLE_CONFIG = BASE_DIR / 'config.example.json'
HISTORY_FILE = DATA_DIR / 'print_history.json'
MAX_HISTORY_ITEMS = 50

DEFAULT_CONFIG = {
    'organizationName': "Mike's Carnivores",
    'printerModel': 'Thermal TX310',
    'dataSourceType': 'googleApi',
    'spreadsheetUrl': 'https://docs.google.com/spreadsheets/d/1-DotBm-dcIWeq0gp8zIL8aejQ1NZqaJ7sQOWZKh7EN4/edit?gid=0#gid=0',
    'spreadsheetId': '1-DotBm-dcIWeq0gp8zIL8aejQ1NZqaJ7sQOWZKh7EN4',
    'apiKey': '',
    'sheetName': 'Sheet1',
    'searchColumn': 'Name',
    'printerType': 'network',
    'hostIp': '10.0.0.20',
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
        {'variableName': 'URL', 'sheetColumn': 'URL', 'fallback': 'mikescarnivores.com'},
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
                    'id': 'logo_img',
                    'type': 'image',
                    'x': 1.1,
                    'y': 18.4,
                    'width': 22.6,
                    'height': 53.9,
                    'size': 50,
                    'src': 'assets/mikes_carnivores_stamp.png',
                    'rotation': 270,
                    'valueMode': 'static'
                },
                {
                    'id': 'plant_name_text',
                    'type': 'text',
                    'x': 24,
                    'y': 5.2,
                    'width': 48.1,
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
                    'x': 23.9,
                    'y': 56.1,
                    'width': 48.1,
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
                    'id': 'logo_img',
                    'type': 'image',
                    'x': 1.1,
                    'y': 18.4,
                    'width': 22.6,
                    'height': 53.9,
                    'size': 50,
                    'src': 'assets/mikes_carnivores_stamp.png',
                    'rotation': 270,
                    'valueMode': 'static'
                },
                {
                    'id': 'plant_name_text',
                    'type': 'text',
                    'x': 24,
                    'y': 3.5,
                    'width': 48.1,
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
                    'x': 23.9,
                    'y': 44.5,
                    'width': 48.1,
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
                    'x': 23.9,
                    'y': 67,
                    'width': 48.1,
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
                'id': 'logo_img',
                'type': 'image',
                'x': 1.1,
                'y': 18.4,
                'width': 22.6,
                'height': 53.9,
                'size': 50,
                'src': 'assets/mikes_carnivores_stamp.png',
                'rotation': 270,
                'valueMode': 'static'
            },
            {
                'id': 'plant_name_text',
                'type': 'text',
                'x': 24,
                'y': 5.2,
                'width': 48.1,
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
                'x': 23.9,
                'y': 56.1,
                'width': 48.1,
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

def get_or_create_config():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not CONFIG_FILE.exists():
        legacy_config = BASE_DIR / 'config.json'
        if legacy_config.exists() and legacy_config != CONFIG_FILE:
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
            save_config(DEFAULT_CONFIG)
            return DEFAULT_CONFIG
    try:
        with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
            for k, v in DEFAULT_CONFIG.items():
                if k not in cfg:
                    cfg[k] = v
            return cfg
    except Exception as e:
        print(f'Error reading config.json: {e}', file=sys.stderr)
        return DEFAULT_CONFIG

def save_config(config_data):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        with open(CONFIG_FILE, 'w', encoding='utf-8') as f:
            json.dump(config_data, f, indent=2)
        return True
    except Exception as e:
        print(f'Error writing config.json: {e}', file=sys.stderr)
        return False

def get_history():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not HISTORY_FILE.exists():
        return []
    try:
        with open(HISTORY_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:
        print(f'Error reading print_history.json: {e}', file=sys.stderr)
        return []

def add_history_entry(entry):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    history = get_history()
    history = [h for h in history if h.get('id') != entry.get('id')]
    history.insert(0, entry)
    history = history[:MAX_HISTORY_ITEMS]
    try:
        with open(HISTORY_FILE, 'w', encoding='utf-8') as f:
            json.dump(history, f, indent=2)
        return True
    except Exception as e:
        print(f'Error writing print_history.json: {e}', file=sys.stderr)
        return False

def clear_history():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        with open(HISTORY_FILE, 'w', encoding='utf-8') as f:
            json.dump([], f, indent=2)
        return True
    except Exception as e:
        print(f'Error clearing print_history.json: {e}', file=sys.stderr)
        return False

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
            output = subprocess.check_output(['powershell', '-Command', cmd], stderr=subprocess.DEVNULL, timeout=3).decode('utf-8')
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
    action_cmd = 'SET TEAR ON\n' if post_print_action == 'tear' else ''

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

def build_tspl_diagnostic_label(copies=1, label_w_inch=4.0, label_h_inch=1.0, media_type='mark', mark_h_inch=0.12, mark_offset_inch=0.0, print_method='transfer'):
    sensor_cmd = f'BLINE {mark_h_inch:.2f}, {mark_offset_inch:.2f}\n' if media_type == 'mark' else 'GAP 0.12, 0\n'
    ribbon_cmd = 'SET RIBBON ON\n' if print_method == 'transfer' else 'SET RIBBON OFF\n'
    cmd = (
        f'SIZE {label_w_inch:.2f}, {label_h_inch:.2f}\n'
        f'{sensor_cmd}'
        f'{ribbon_cmd}'
        'SET TEAR ON\n'
        'OFFSET 0\n'
        'DIRECTION 1\n'
        'CLS\n'
        'BOX 10,10,1190,290,3\n'
        'TEXT 50,40,"3",0,2,2,"PLANT STAKE PRINTER"\n'
        'TEXT 50,110,"2",0,1,1,"TSC TX310 Diagnostic (BLINE OK)"\n'
        'TEXT 50,160,"1",0,1,1,"Size: 4.0 x 1.0 in | 300 DPI | Thermal Transfer"\n'
        'TEXT 50,210,"1",0,1,1,"Status: Connected & Ready"\n'
        'QRCODE 960,35,M,6,A,0,"https://mikescarnivores.com"\n'
        f'PRINT {copies},1\n'
    )
    return cmd.encode('utf-8')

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
        with socket.create_connection((ip, int(port)), timeout=timeout) as s:
            s.sendall(data_bytes)
        return True, f'Sent {len(data_bytes)} bytes to {ip}:{port}'
    except socket.timeout:
        return False, f'Connection to network printer {ip}:{port} timed out after {timeout}s'
    except ConnectionRefusedError:
        return False, f'Connection refused by printer at {ip}:{port}. Is port 9100 open?'
    except Exception as e:
        return False, f'Network print error to {ip}:{port}: {str(e)}'

def send_host_spooler_print(printer_name, data_bytes):
    platform = sys.platform
    with tempfile.NamedTemporaryFile(delete=False, suffix='.prn') as f:
        f.write(data_bytes)
        temp_path = f.name
    try:
        if platform.startswith('darwin') or platform.startswith('linux'):
            cmd = ['lpr', '-P', printer_name, '-l', temp_path] if printer_name else ['lpr', '-l', temp_path]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
            if res.returncode != 0:
                cmd_lp = ['lp', '-d', printer_name, '-o', 'raw', temp_path] if printer_name else ['lp', '-o', 'raw', temp_path]
                res_lp = subprocess.run(cmd_lp, capture_output=True, text=True, timeout=5)
                if res_lp.returncode != 0:
                    return False, f'CUPS print error: {res.stderr or res_lp.stderr}'
            return True, f"Sent job to host printer '{printer_name}'"
        elif platform.startswith('win'):
            cmd = ['powershell', '-Command', f"Get-Content -Path '{temp_path}' -Raw | Out-Printer -Name '{printer_name}'"]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
            if res.returncode != 0:
                return False, f'Windows print error: {res.stderr}'
            return True, f"Sent job to Windows printer '{printer_name}'"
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
        serve_dir = str(DIST_DIR) if DIST_DIR.exists() else str(BASE_DIR)
        super().__init__(*args, directory=serve_dir, **kwargs)

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        if self.path == '/api/config':
            config = get_or_create_config()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
            self.end_headers()
            self.wfile.write(json.dumps(config).encode('utf-8'))
            return

        if self.path == '/api/history':
            history = get_history()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
            self.end_headers()
            self.wfile.write(json.dumps(history).encode('utf-8'))
            return

        if self.path == '/api/printers':
            printers = get_host_printers()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
            self.end_headers()
            self.wfile.write(json.dumps({'printers': printers}).encode('utf-8'))
            return

        path_without_query = self.path.split('?')[0]
        full_path = DIST_DIR / path_without_query.lstrip('/')
        if not full_path.exists() and not full_path.is_file() and not self.path.startswith('/api/'):
            index_path = DIST_DIR / 'index.html'
            if index_path.exists():
                self.send_response(200)
                self.send_header('Content-Type', 'text/html')
                self.end_headers()
                with open(index_path, 'rb') as f:
                    self.wfile.write(f.read())
                return

        super().do_GET()

    def do_POST(self):
        content_length = int(self.headers.get('Content-Length', 0))
        body_bytes = self.rfile.read(content_length)
        data = {}
        if body_bytes:
            try:
                data = json.loads(body_bytes.decode('utf-8'))
            except Exception:
                pass

        if self.path == '/api/config':
            try:
                if save_config(data):
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': True}).encode('utf-8'))
                else:
                    self.send_response(500)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'Write failed'}).encode('utf-8'))
            except Exception as e:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
            return

        if self.path == '/api/history':
            try:
                if add_history_entry(data):
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': True}).encode('utf-8'))
                else:
                    self.send_response(500)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'Write failed'}).encode('utf-8'))
            except Exception as e:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
            return

        if self.path == '/api/test-print':
            config = get_or_create_config()
            target_ip = data.get('hostIp') or config.get('hostIp', '10.0.0.20')
            target_port = int(data.get('hostPort') or config.get('hostPort', 9100))
            printer_type = data.get('printerType') or config.get('printerType', 'network')
            copies = int(data.get('copies', 1))
            label_w = float(data.get('labelWidth') or config.get('labelWidth', 4.0))
            label_h = float(data.get('labelHeight') or config.get('labelHeight', 1.0))
            media_type = data.get('mediaType') or config.get('mediaType', 'mark')
            mark_h = float(data.get('markHeight') if data.get('markHeight') is not None else config.get('markHeight', 0.12))
            mark_offset = float(data.get('markOffset') if data.get('markOffset') is not None else config.get('markOffset', 0.0))
            print_method = data.get('printMethod') or config.get('printMethod', 'transfer')

            if printer_type == 'network':
                tspl_data = build_tspl_diagnostic_label(
                    copies=copies,
                    label_w_inch=label_w,
                    label_h_inch=label_h,
                    media_type=media_type,
                    mark_h_inch=mark_h,
                    mark_offset_inch=mark_offset,
                    print_method=print_method
                )
                ok, msg = send_raw_tcp_print(target_ip, target_port, tspl_data, timeout=4.0)
                status_code = 200 if ok else 500
                self.send_response(status_code)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': ok, 'message': msg}).encode('utf-8'))
                return
            elif printer_type == 'host':
                printer_name = data.get('hostPrinterName') or config.get('hostPrinterName', '')
                tspl_data = build_tspl_diagnostic_label(
                    copies=copies,
                    label_w_inch=label_w,
                    label_h_inch=label_h,
                    media_type=media_type,
                    mark_h_inch=mark_h,
                    mark_offset_inch=mark_offset,
                    print_method=print_method
                )
                ok, msg = send_host_spooler_print(printer_name, tspl_data)
                status_code = 200 if ok else 500
                self.send_response(status_code)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': ok, 'message': msg}).encode('utf-8'))
                return
            else:
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'message': 'Browser print selected'}).encode('utf-8'))
                return

        if self.path == '/api/print':
            config = get_or_create_config()
            printer_type = data.get('printerType') or config.get('printerType', 'network')
            target_ip = data.get('hostIp') or config.get('hostIp', '10.0.0.20')
            target_port = int(data.get('hostPort') or config.get('hostPort', 9100))
            printer_lang = (data.get('printerLanguage') or config.get('printerLanguage', 'tspl')).lower()
            copies = int(data.get('copies', 1))
            label_w = float(data.get('labelWidth') or config.get('labelWidth', 4.0))
            label_h = float(data.get('labelHeight') or config.get('labelHeight', 1.0))
            gap = float(data.get('gap') or config.get('gap', 0.12))
            direction = int(data.get('direction') or config.get('direction', 1))
            darkness = int(data.get('darkness') or config.get('darkness', 10))
            speed = int(data.get('speed') or config.get('speed', 4))
            media_type = data.get('mediaType') or config.get('mediaType', 'mark')
            mark_h = float(data.get('markHeight') if data.get('markHeight') is not None else config.get('markHeight', 0.12))
            mark_offset = float(data.get('markOffset') if data.get('markOffset') is not None else config.get('markOffset', 0.0))
            print_method = data.get('printMethod') or config.get('printMethod', 'transfer')
            post_print_action = data.get('postPrintAction') or config.get('postPrintAction', 'tear')
            invert_raster = bool(data.get('invertColors') if data.get('invertColors') is not None else config.get('invertColors', True))

            raw_bitmap_b64 = data.get('bitmapBase64')
            raw_command_str = data.get('rawCommands')

            print_payload = None

            if raw_bitmap_b64:
                try:
                    bitmap_bytes = base64.b64decode(raw_bitmap_b64)
                    width_bytes = int(data.get('widthBytes', 150))
                    height_dots = int(data.get('heightDots', 300))
                    
                    if printer_lang == 'zpl':
                        # For ZPL, if invert_raster was requested, bytes are handled accordingly
                        hex_str = bitmap_bytes.hex().upper()
                        print_payload = build_zpl_raster_job(hex_str, len(bitmap_bytes), width_bytes, copies, width_dots=width_bytes*8, height_dots=height_dots)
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
                    self.send_response(400)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': f'Invalid bitmap payload: {e}'}).encode('utf-8'))
                    return
            elif raw_command_str:
                print_payload = raw_command_str.encode('utf-8')
            else:
                print_payload = build_tspl_diagnostic_label(
                    copies=copies,
                    label_w_inch=label_w,
                    label_h_inch=label_h,
                    media_type=media_type,
                    mark_h_inch=mark_h,
                    mark_offset_inch=mark_offset,
                    print_method=print_method
                )

            if printer_type == 'network':
                ok, msg = send_raw_tcp_print(target_ip, target_port, print_payload, timeout=5.0)
                status_code = 200 if ok else 500
                self.send_response(status_code)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': ok, 'message': msg}).encode('utf-8'))
                return
            elif printer_type == 'host':
                printer_name = data.get('hostPrinterName') or config.get('hostPrinterName', '')
                ok, msg = send_host_spooler_print(printer_name, print_payload)
                status_code = 200 if ok else 500
                self.send_response(status_code)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': ok, 'message': msg}).encode('utf-8'))
                return
            else:
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'message': 'Ready for browser print'}).encode('utf-8'))
                return

        self.send_response(404)
        self.end_headers()

    def do_DELETE(self):
        if self.path == '/api/history':
            if clear_history():
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True}).encode('utf-8'))
            else:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': 'Clear failed'}).encode('utf-8'))
            return

        self.send_response(404)
        self.end_headers()

def run_server(port=4200):
    httpd = HTTPServer(('', port), AppHandler)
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
