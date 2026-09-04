![Plant Stake Printer](./logo_banner.svg)

[![Angular CI](https://github.com/helfrichmichael/plant-stake-printer/actions/workflows/test.yml/badge.svg)](https://github.com/helfrichmichael/plant-stake-printer/actions/workflows/test.yml)
[![Donate with PayPal](https://img.shields.io/badge/Donate-PayPal-00457C?style=flat&logo=paypal&logoColor=white)](https://www.paypal.com/donate?hosted_button_id=Z3QREAB8DEU6C)

A standalone, OS-agnostic plant stake label design and printing web application. It connects to your Google Sheet inventory and prints labels directly to your thermal printer (such as the **TSC TX310** over Ethernet/Wi-Fi or USB) without requiring any external label printing software or subscriptions.

---

## 🌟 Key Highlights

* 🚫 **Zero External Dependencies**: No proprietary label software required. Everything is handled inside this application.
* 🖨️ **Direct Network Socket Printing (RAW TCP / Port 9100)**: Communicates directly with network thermal printers using native **TSPL/TSPL2** (e.g. TSC TX310), **ZPL II** (Zebra), or 300 DPI 1-bit monochrome rasters.
* 🖥️ **Host OS & Browser Fallbacks**: Also supports local host printer queues (CUPS on macOS/Linux, Windows Spooler) and standard 1-click browser printing (`@page` 4x1").
* 🎨 **Integrated Visual Label Designer**: Customize label dimensions (default 4.0" x 1.0" at 300 DPI), font sizes, weights, multi-line auto-wrap, dynamic QR codes, barcodes, Google Material Icons, and nursery logos.
* 📊 **Google Sheets Live Sync**: Autocomplete plant search from any Google Sheet without needing API keys.
* 📱 **Mobile & Greenhouse Ready**: Access the web interface from any iPad, tablet, iPhone, Android, or laptop across your greenhouse network.

---

## 📸 Application Preview

| 💻 Desktop Dashboard & Live Stake Preview | 📱 Mobile Greenhouse View (Phone / Tablet) |
| :---: | :---: |
| <img src="docs/screenshots/desktop_dashboard.png" alt="Desktop Dashboard" width="550" /> | <img src="docs/screenshots/mobile_view.png" alt="Mobile Greenhouse View" width="280" /> |

### 🎨 Visual WYSIWYG Label Designer
Customize label elements, fonts, nursery stamp logos, Google Material Icons, barcodes, and rotation directly in your browser:

![Visual Label Designer](docs/screenshots/label_designer.png)

---

## 🛠️ System Architecture

```mermaid
graph TD
    User(["Gardener on iPad / Phone / PC"]) -->|"1. Search & Select Plant"| WebApp["Angular Web App"]
    WebApp -->|"2. Fetches Inventory Rows"| GoogleSheets[("Google Sheet / CSV")]
    WebApp -->|"3. Live 300 DPI Rendering"| Preview["Real-Time SVG / Canvas Preview"]
    WebApp -->|"4. HTTP POST /api/print"| Server["Python Backend Server"]
    
    Server -->|"Direct TCP Port 9100 (TSPL / ZPL)"| NetPrinter["TSC TX310 / Network Thermal Printer"]
    Server -->|"CUPS / Windows Spooler"| HostPrinter["Host USB / System Printer"]
    WebApp -->|"window.print fallback"| BrowserPrint["Browser Print Dialog"]
```

---

## 🖥️ Quick Start (1-Click Launch)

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
2. The launcher starts the local server and opens **`http://localhost:4200`** in your browser.

### 🐳 Docker & Docker Compose
To run Plant Stake Printer on a home server, Raspberry Pi, Unraid, or local Docker:

```bash
# Option 1: Using Docker Compose (recommended - mounts persistent ./data volume)
docker compose up -d

# Option 2: Using Docker CLI (prebuilt image from Docker Hub)
docker run -d \
  --name plant-stake-printer \
  --restart unless-stopped \
  -p 4200:4200 \
  -v $(pwd)/data:/app/data \
  mikeah/plant-stake-printer:latest
```

Access the web interface at `http://<server-ip>:4200`.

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
2. The Python backend server (running locally inside your greenhouse/home network) receives the job and creates a local raw TCP socket connection (`socket.socket`) directly to the thermal printer's local IP (e.g., `10.0.0.31:9100`).
3. The TSPL commands and raster bitmap stream directly across your local LAN to the printer.
*Your remote device does **not** need direct LAN socket access to port 9100—the Python server automatically acts as the local print gateway.*

---

## ⚙️ In-App Configuration

All settings can be customized directly in the web browser by clicking the **⚙️ Settings** icon in the header.

### 1. 🖨️ Printer & Network
* **Print Connection Method**:
  * **Network Printer (Ethernet / Wi-Fi)**: Enter your printer IP (e.g. `10.0.0.20`) and port (`9100`). Select your printer language (**TSPL** for TSC TX310, **ZPL** for Zebra).
  * **Host System Printer**: Spools to any printer installed in the host OS print queue.
  * **Browser Print**: Uses browser printing with `@page` sizing.
* **Test Print**: Click **"Test Print"** to send a diagnostic test label and verify connection.

### 2. 🎨 Label Designer & Template
* **Dimensions**: Width (default: `4.0"`), Height (default: `1.0"`), DPI (`300` DPI for TSC TX310).
* **Template Elements**:
  * **Text Blocks**: Bind to `{PLANT_NAME}`, website `{URL}`, care info `{CARE}`, or price `{PRICE}` with customizable font size, weight, and alignment.
  * **QR Code**: Dynamically generated from your spreadsheet URL with customizable error correction.
  * **Graphic Logo**: Customizable plant badge/nursery logo.
* **Live Preview**: See your label design update in real-time as you tweak coordinates and fonts.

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
Navigate to `http://localhost:4200/`.

### Step 3: Run Unit Tests
```bash
npm test
```

### Step 4: Build Production Bundle
```bash
npm run build
```

---

## 📄 License

MIT License. Feel free to use and adapt for your nursery, greenhouse, or botanical collection!
