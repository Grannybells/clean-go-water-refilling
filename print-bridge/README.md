# print-bridge

Local print service for the POS receipt printer. The app builds each receipt
as ESC/POS bytes (`app/src/lib/receipt.ts`) and POSTs them here after checkout;
this service passes them unchanged to a Windows printer queue.

Run it on the Windows PC the printer is plugged into. It needs Node 18+ and has no dependencies.

## One-time printer setup

Find the printer's USB port (Control Panel → Devices and Printers, or
`Get-PrinterPort` in PowerShell). Then create a raw printer queue for it with the
built-in Generic / Text Only driver:

```powershell
Add-PrinterDriver -Name "Generic / Text Only"
Add-Printer -Name "XPrinter POS" -DriverName "Generic / Text Only" -PortName "USB004"
```

## Run

Double-click `start.cmd`, or run:

```
node server.js
```

| Env var        | Default         | Notes                                              |
|----------------|-----------------|----------------------------------------------------|
| `PRINTER_NAME` | `XPrinter POS`  | Windows printer queue name                         |
| `PORT`         | `17777`         |                                                    |
| `HOST`         | `127.0.0.1`     | Set to `0.0.0.0` for tablets on the LAN to reach it |

Endpoints: `GET /health`, `POST /print` with body `{ "data": [27, 64, ...] }`.

## App settings (`app/.env`)

- `EXPO_PUBLIC_PRINT_URL`: where the app finds this service. The default is
  `http://localhost:17777`, or `http://10.0.2.2:17777` on the Android emulator.
  Set it to `http://<pc-ip>:17777` for a real tablet on the LAN.
- `EXPO_PUBLIC_RECEIPT_WIDTH`: characters per line. Use `32` for 58mm paper (the default) or `48` for 80mm paper.
