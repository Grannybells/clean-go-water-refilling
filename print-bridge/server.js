// Local print service for the Clean & Go POS.
//
// The app builds the receipt as ESC/POS bytes and POSTs them here; this
// service hands them unchanged to a Windows printer queue. Run it on the
// PC the receipt printer is plugged into:  node server.js
//
// Env:
//   PRINTER_NAME  Windows printer queue name  (default "XPrinter POS")
//   PORT          listen port                 (default 17777)
//   HOST          listen address              (default 127.0.0.1; use 0.0.0.0
//                 to accept phones/tablets on the LAN)

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const PRINTER = process.env.PRINTER_NAME || "XPrinter POS";
const PORT = Number(process.env.PORT || 17777);
const HOST = process.env.HOST || "127.0.0.1";
const PS_SCRIPT = path.join(__dirname, "raw-print.ps1");
const MAX_BODY = 512 * 1024;

// One job at a time so receipts never interleave on paper.
let queue = Promise.resolve();

function printBytes(bytes) {
  const job = queue.then(
    () =>
      new Promise((resolve, reject) => {
        const file = path.join(
          os.tmpdir(),
          `receipt-${crypto.randomUUID()}.bin`,
        );
        fs.writeFileSync(file, bytes);
        execFile(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            PS_SCRIPT,
            "-PrinterName",
            PRINTER,
            "-Path",
            file,
          ],
          { windowsHide: true, timeout: 30000 },
          (err, _stdout, stderr) => {
            fs.rm(file, { force: true }, () => {});
            if (err) {
              const msg = String(stderr || err.message)
                .split(/\r?\n/)
                .find((l) => l.trim()) || "Print failed";
              reject(new Error(msg.trim()));
            } else {
              resolve();
            }
          },
        );
      }),
  );
  queue = job.catch(() => {});
  return job;
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  // Lets Chrome call localhost from a page served over the internet.
  res.setHeader("Access-Control-Allow-Private-Network", "true");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === "GET" && req.url === "/health") {
    return send(res, 200, { ok: true, printer: PRINTER });
  }

  if (req.method === "POST" && req.url === "/print") {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        send(res, 413, { message: "Receipt too large" });
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", async () => {
      if (res.writableEnded) return;
      let data;
      try {
        data = JSON.parse(Buffer.concat(chunks).toString("utf8")).data;
      } catch {
        return send(res, 400, { message: "Body must be JSON" });
      }
      if (
        !Array.isArray(data) ||
        data.length === 0 ||
        !data.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)
      ) {
        return send(res, 400, { message: "data must be an array of bytes" });
      }
      try {
        await printBytes(Buffer.from(data));
        console.log(`${new Date().toLocaleTimeString()} printed ${data.length} bytes`);
        send(res, 200, { ok: true });
      } catch (err) {
        console.error(`${new Date().toLocaleTimeString()} print failed:`, err.message);
        send(res, 500, { message: err.message });
      }
    });
    return;
  }

  send(res, 404, { message: "Not found" });
});

server.listen(PORT, HOST, () => {
  console.log(`Print service on http://${HOST}:${PORT} -> printer "${PRINTER}"`);
});
