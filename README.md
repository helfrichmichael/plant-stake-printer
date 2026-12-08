![Plant Stake Printer](./logo_banner.svg)

[![CI](https://github.com/helfrichmichael/plant-stake-printer/actions/workflows/test.yml/badge.svg)](https://github.com/helfrichmichael/plant-stake-printer/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Donate with PayPal](https://img.shields.io/badge/Donate-PayPal-00457C?style=flat&logo=paypal&logoColor=white)](https://www.paypal.com/donate?hosted_button_id=Z3QREAB8DEU6C)

A standalone, OS-agnostic plant stake label design and printing web application. It connects to your Google Sheet inventory and prints labels directly to your thermal printer (such as the **TSC TX310** over Ethernet/Wi-Fi or USB) without requiring any external label printing software or subscriptions.

---

## 🌟 Key Highlights

* 🚫 **Zero External Dependencies**: No proprietary label software required. Everything is handled inside this application.
* 🖨️ **Direct Network Socket Printing (RAW TCP / Port 9100)**: Communicates directly with network thermal printers using native **TSPL/TSPL2** (e.g. TSC TX310), **ZPL II** (Zebra), or 300 DPI 1-bit monochrome rasters.
* 🖥️ **Host OS & Browser Fallbacks**: Also supports local host printer queues (CUPS on macOS/Linux, raw Windows Spooler) and standard 1-click browser printing (`@page` 4×1").
* 🏷️ **Multi-Template Presets & Quick Switcher**: Create, duplicate, and toggle between multiple label presets (e.g. standard 4×1" pot stakes, seedling tags, retail tags) with 1-click switcher pills on the main dashboard.
* 🎨 **Integrated Visual Label Designer**: Full WYSIWYG editor with draggable positioning, font and alignment controls, multi-line auto-wrap, dynamic QR codes, Google Material Icons, and nursery logos.
* 📐 **Stake Shape & Cutoff Geometry**: Support for **Pointed Plant Stakes** (with adjustable printable cutoff %, e.g., 72% printable before the soil insertion taper) and **Standard Rectangle Tags**.
* ⚡ **Dynamic Form Generation**: The print form automatically adapts its input fields to match any `{VARIABLE}` placeholders in the active template, with auto-resolving `{DATE}` support and a 1-click "Today" date button.
* 📊 **Google Sheets Live Sync**: Autocomplete plant search from any public Google Sheet without needing API keys (or optionally via Google Sheets API v4).
* 📱 **Mobile & Greenhouse Ready**: Access the web interface from any iPad, tablet, iPhone, Android, or laptop across your greenhouse network.

---

## 📸 Application Preview

| 💻 Desktop Dashboard & Live Stake Preview | 📱 Mobile Greenhouse View (Phone / Tablet) |
| :---: | :---: |
| <img src="docs/screenshots/desktop_dashboard.png" alt="Desktop Dashboard" width="550" /> | <img src="docs/screenshots/mobile_view.png" alt="Mobile Greenhouse View" width="280" /> |

### 🎨 Visual WYSIWYG Label Designer
Customize label elements, fonts, nursery stamp logos, Google Material Icons, QR codes, and rotation directly in your browser:

![Visual Label Designer](docs/screenshots/label_designer.png)

---

## 🛠️ System Architecture

```mermaid
graph TD
    User(["Gardener on iPad / Phone / PC"]) -->|"1. Search & Select Plant"| WebApp["Angular Web App"]
    WebApp -->|"2. Fetches Inventory Rows"| GoogleSheets[("Google Sheet / CSV")]
    WebApp -->|"3. Live 300 DPI Rendering"| Preview["Real-Time Canvas Preview"]
    WebApp -->|"4. HTTP POST /api/print"| Server["Python Backend Server"]
    
    Server -->|"Direct TCP Port 9100 (TSPL / ZPL)"| NetPrinter["TSC TX310 / Network Thermal Printer"]
    Server -->|"CUPS / Windows Spooler"| HostPrinter["Host USB / System Printer"]
    WebApp -->|"window.print fallback"| BrowserPrint["Browser Print Dialog"]
```

---

## 🖨️ Recommended Hardware

Plant Stake Printer works with any TSPL/ZPL thermal printer or host/browser printer, and is built and tested around this 300 DPI thermal transfer setup:

| Component | Recommended Item | Details |
| :--- | :--- | :--- |
| **Printer (with roller)** | [TSC TX310 (`TX310-A002-1201`)](https://www.barcodefactory.com/tsc/printers/tx310/tx310-a002-1201) | 300 DPI thermal transfer desktop printer with Ethernet/USB, LCD display, native TSPL/ZPL, and roller for thick plastic pot stakes |
| **Plant Stakes** | [4" × 1" White Thermal Pot Stakes (`BAR-SX4X1-WH-EA`)](https://www.barcodefactory.com/barcodefactory/bar-sx4x1-wh-ea) | Durable white plastic pointed plant stakes on a single roll; matches the built-in 4×1" templates out of the box |
| **Thermal Ribbon** | [Wax/Resin Ribbon Roll (`BCF110300-2-EA`)](https://www.barcodefactory.com/barcodefactory/ribbons/wax-resin/bcf110300-2-ea) | 4.33" × 984 ft (110 mm × 300 m) black wax/resin ribbon (1" core) for crisp, water- and smudge-resistant stake printing |

---

## 🖥️ Quick Start (1-Click Launch)

> [!TIP]
> **Prerequisites:** **Python 3** is required to run the local server. If you download a prebuilt package from [GitHub Releases](https://github.com/helfrichmichael/plant-stake-printer/releases), Node.js is not required. If you clone this repository from source, **Node.js 22+** is needed once for the initial frontend build.

### 🍎 macOS (1-Click Launch)
1. Double-click **`start.command`** in the project root.
2. The launcher compiles the app if needed, starts the local server, and opens **`http://localhost:4200`** in your default browser.
3. Click the ⚙️ **Settings** icon in the header to enter your printer's IP address and Google Sheet URL.

> [!NOTE]
> **First-Time macOS Gatekeeper Setup:**
> If macOS blocks `start.command` on first launch:
> 1. Open **System Settings > Privacy & Security**.
> 2. Scroll to the **Security** section and click **"Open Anyway"** next to `start.command`.

### 🪟 Windows (1-Click Launch)
1. Double-click **`start.bat`** in the project root.
2. The launcher compiles the app if needed, starts the local server, and opens **`http://localhost:4200`** in your browser.

### 🐳 Docker & Docker Compose
To run Plant Stake Printer on a home server, Raspberry Pi, Unraid, or local Docker:

```bash
# Option 1: Using Docker Compose (recommended - pulls prebuilt image & mounts persistent ./data volume)
docker compose up -d

# To build locally from source with Docker Compose instead:
docker compose up -d --build

# Option 2: Using Docker CLI (prebuilt image from Docker Hub)
docker run -d \
  --name plant-stake-printer \
  --restart unless-stopped \
  -p 4200:4200 \
  -v $(pwd)/data:/app/data \
  mikeah/plant-stake-printer:latest
```

Access the web interface at `http://<server-ip>:4200`.

### 🔄 Configuration & Updating
* **First-Run Setup & Storage Location**: On first launch, `server.py` automatically creates `config.json` by copying `config.example.json` (only if `config.json` does not already exist). All settings—including printer IP, Google Sheet URL, custom templates, and uploaded nursery logos—are saved in `config.json`, while recent jobs are saved in `print_history.json`. By default they are stored outside the app folder so updates never wipe them:
  * **macOS**: `~/Library/Application Support/Plant Stake Printer/`
  * **Windows**: `%APPDATA%\Plant Stake Printer\`
  * **Linux**: `~/.config/plant-stake-printer/`
  * **Docker / Portable**: Uses `DATA_DIR` (`/app/data` in Docker) or a local `./data/` folder next to `server.py` if present.
* **Automatic Schema Backfill**: When upgrading to a newer release, any newly added top-level config fields are automatically merged with defaults without overwriting your existing settings.
* **Updating macOS / Windows Prebuilt ZIPs**: Replace your `plant-stake-printer` folder with the newly downloaded release and launch `start.command` / `start.bat`—your settings, templates, logos, and print history persist automatically in your OS user-data folder. *(If upgrading from an older release that stored `config.json` inside the app folder, copy it into the new folder once before deleting the old one so it auto-migrates. macOS Gatekeeper may also ask you to re-approve `start.command` for a newly downloaded ZIP.)*
* **Updating Docker / Unraid**: Pull and recreate the container (`docker compose pull && docker compose up -d`, or click **Update** in Unraid). As long as your `/app/data` volume stays mounted, your `config.json` and `print_history.json` persist automatically.
* **Updating from Source**: `config.json`, `print_history.json`, and `data/` are gitignored, so `git pull` preserves them safely. Run `npm install && npm run build` after pulling so the compiled `dist/` frontend updates before relaunching `start.command` / `start.bat`.

---

## 🔒 Security & Remote Access

> [!WARNING]
> **Do NOT Forward Ports on Your Router!**
> This application does not include built-in user authentication. **Never forward port `4200` (or raw printer port `9100`) directly to the public internet** via router port forwarding.

If you need to search inventory and print plant stakes remotely from outside your local greenhouse or home network (e.g., from your phone or laptop while away):

### 🛡️ Recommended Remote Access Methods
1. **Private Mesh VPN (Tailscale / WireGuard) — Recommended**:
   - Install [Tailscale](https://tailscale.com/) or WireGuard on the machine running Plant Stake Printer and on your remote phone/laptop.
   - Access the web interface securely at `http://<tailscale-ip>:4200` from anywhere in the world.
2. **Cloudflare Tunnel (`cloudflared`) + Cloudflare Zero Trust**:
   - Use a Cloudflare Tunnel to expose `localhost:4200` to your custom domain.
   - Enforce an authentication policy (e.g., One-Time Email PIN, Google OAuth, or GitHub SSO) via Cloudflare Access.

### 🌐 How Remote Network Printing Works
When you click **"Print Stake"** from a remote phone or laptop outside your home network:
1. Your remote browser renders the 300 DPI high-resolution monochrome label raster and sends an HTTP POST request to the Python backend server over your secure VPN / HTTPS tunnel.
2. The Python backend server (running locally inside your greenhouse/home network) receives the job and creates a local raw TCP socket connection (`socket.socket`) directly to the thermal printer's local IP (e.g., `192.168.1.100:9100`).
3. The TSPL/ZPL commands and raster bitmap stream directly across your local LAN to the printer.
*Your remote device does **not** need direct LAN socket access to port 9100—the Python server automatically acts as the local print gateway.*

---

## ⚙️ In-App Configuration

All settings can be customized directly in the web browser by clicking the **⚙️ Settings** icon in the header.

### 1. 🖨️ Printer & Network
* **Print Connection Method**:
  * **Network Printer (Ethernet / Wi-Fi)**: Enter your printer IP (e.g. `192.168.1.100`) and port (`9100`). Select your printer language (**TSPL** for TSC TX310, **ZPL** for Zebra).
  * **Host System Printer**: Auto-discovers and spools raw print jobs to printers installed in the host OS print queue (CUPS on macOS/Linux, raw `winspool.drv` on Windows).
  * **Browser Print**: Uses browser printing with `@page` sizing.
* **Test Print**: Click **"Test Print"** to send a diagnostic test label (TSPL or ZPL) and verify connection.

### 2. 🎨 Multi-Template Management & Label Designer
* **Template Presets**:
  * Manage multiple named templates (e.g., **Default 4×1 Stake Label**, **Seedling 4×1 Stake Label**, or custom sizes).
  * **Duplicate**, **Create New**, or **Delete** templates directly within the Settings dialog.
* **1-Click Quick Template Switcher**:
  * When multiple templates are configured, an interactive **Template Switcher** pill bar appears at the top of the main print screen, allowing gardeners to switch label layouts instantly while keeping the current plant selected.
* **⚡ Dynamic Form Adaptation**:
  * The print input form automatically parses the active template for all dynamic `{VARIABLE}` placeholders and generates matching input fields with intuitive icons.
  * Guarantees primary `{PLANT_NAME}` and `{URL}` inputs, plus any extra placeholders defined in the active template (e.g., `{DATE}`, `{CARE}`, `{BATCH}`).
* **📅 Date Auto-Resolution & "Today" Quick-Insert**:
  * Any `{DATE}` or `{TODAY}` variable placeholder automatically defaults to the current date (e.g., `Sep 6, 2026`).
  * Includes a dedicated 📅 **"Today"** quick-insert button next to date fields to set or refresh today's date in one click.
  * Smart column auto-matching detects spreadsheet date columns (`Date`, `Planted`, `Potting Date`, `Sow Date`).
* **📐 Physical Tag Shape & Insertion Cutoff**:
  * **Pointed Plant Stake**: Models a physical pot stake with a tapered soil insertion tip. Set the **Printable Cutoff Percentage** (e.g., `72%`) so text and QR codes never bleed into the angled soil tip.
  * **Standard Rectangle Tag**: Full-bleed rectangular layout for flat pots, seedling trays, or standard adhesive labels.
  * **Live Realistic Stake Model**: The main preview renders the exact physical stake shape and aspect ratio in real time.
* **Static vs. Dynamic Elements**:
  * Elements can be toggled between **Dynamic** (populated from Google Sheets / user input) and **Static** (locked fixed text, permanent nursery tagline, or static branding icon).
* **WYSIWYG Designer Tools**:
  * **Interactive Canvas**: Drag and resize text boxes, QR codes, Google Material Icons, and logo images with alignment toolbar helpers and 90° angle snapping.
  * **Typography**: Customizable font size, bold/normal weight, line height, text alignment, and multi-line auto-wrap.
  * **Logo & Stamp Assets**: Upload nursery logo images directly (PNG, SVG, JPG, WebP) or reference bundled assets.
  * **Rotation**: Rotate individual elements 0°–360° with quick 90°/180° buttons (ideal for vertical nursery branding stamps along the stake stem).

### 3. 📊 Inventory Sheet & Field Mappings
* **Google Sheet URL**: Paste your Google Sheet link (make sure it is set to *"Anyone with the link can view"*).
* **Test & Fetch Sheet Columns**: Auto-detects all column headers in your worksheet.
* **Auto-Match Columns**: Automatically maps spreadsheet columns to label template variables.

---

## 🚀 Manual Setup & Development

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Run Development Server
```bash
npm start
```
This automatically launches both the Python API backend (`http://127.0.0.1:4201`) and the Angular dev server (`http://localhost:4200`, proxying `/api/*` via `proxy.conf.json`).

*(Or build and serve the full production bundle from a single process: `npm run build && python3 server.py`.)*

### Step 3: Run Unit Tests
```bash
# Angular frontend tests
npm test

# Python backend tests
python3 -m unittest test_server.py -v
```

### Step 4: Build Production Bundle
```bash
npm run build
```

---

## 📄 License

Licensed under the [MIT License](./LICENSE). Feel free to use and adapt for your nursery, greenhouse, or botanical collection!
