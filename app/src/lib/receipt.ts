import { RECEIPT_WIDTH } from "./constants";

// Builds an ESC/POS byte stream for 58mm/80mm thermal receipt printers.
// Text is kept to plain ASCII so it prints the same on every code page.

const ESC = 0x1b;
const GS = 0x1d;
// Default line height on 203dpi printers like the Xprinter (~3.75mm).
const DOTS_PER_LINE = 30;

export interface ReceiptLine {
  desc: string;
  qty: number;
  unit: number;
}

export interface ReceiptData {
  docno: string;
  printedAt: Date;
  txnDate?: string | null;
  branchName?: string | null;
  cashier?: string | null;
  customerName?: string | null;
  customerCode?: string | null;
  customerAddress?: string | null;
  mode: "walkin" | "pickup" | "delivery";
  paymentLabel: string;
  payLater: boolean;
  lines: ReceiptLine[];
  total: number;
  tendered?: number | null;
  change?: number | null;
  // Printed under the header, e.g. "CUSTOMER COPY".
  copyLabel?: string | null;
}

const MODE_LABELS: Record<ReceiptData["mode"], string> = {
  walkin: "Walk-in",
  pickup: "Pickup",
  delivery: "Delivery",
};

function ascii(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/₱/g, "P")
    .replace(/[^\x20-\x7e]/g, "?");
}

function money(n: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function dateTime(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if (line.length + 1 + word.length <= width) line += ` ${word}`;
    else {
      out.push(line);
      line = word;
    }
    while (line.length > width) {
      out.push(line.slice(0, width));
      line = line.slice(width);
    }
  }
  if (line) out.push(line);
  return out.length ? out : [""];
}

class EscPos {
  private bytes: number[] = [];
  private width: number;
  constructor(width: number) {
    this.width = width;
    this.raw(ESC, 0x40); // initialize
  }
  raw(...b: number[]) {
    this.bytes.push(...b);
    return this;
  }
  text(s: string) {
    for (const ch of ascii(s)) this.bytes.push(ch.charCodeAt(0));
    return this;
  }
  line(s = "") {
    return this.text(s).raw(0x0a);
  }
  align(a: "left" | "center" | "right") {
    return this.raw(ESC, 0x61, a === "left" ? 0 : a === "center" ? 1 : 2);
  }
  bold(on: boolean) {
    return this.raw(ESC, 0x45, on ? 1 : 0);
  }
  size(mode: "normal" | "tall" | "big") {
    // ESC ! n: 0x10 = double height, 0x20 = double width
    return this.raw(ESC, 0x21, mode === "normal" ? 0 : mode === "tall" ? 0x10 : 0x30);
  }
  rule(ch = "-") {
    return this.line(ch.repeat(this.width));
  }
  pair(left: string, right: string, width = this.width) {
    const l = ascii(left);
    const r = ascii(right);
    const space = width - l.length - r.length;
    if (space >= 1) return this.line(l + " ".repeat(space) + r);
    return this.line(l).line(r.padStart(width));
  }
  // Blank paper, n lines tall. Fractions allowed (e.g. 1.5): uses ESC J,
  // which feeds by dots; a default text line is about 30 dots.
  feed(n: number) {
    const dots = Math.max(1, Math.min(255, Math.round(n * DOTS_PER_LINE)));
    return this.raw(ESC, 0x4a, dots);
  }
  feedAndCut() {
    return this.raw(ESC, 0x64, 4).raw(GS, 0x56, 0x42, 0x00);
  }
  build(): number[] {
    return this.bytes;
  }
}

export function buildReceipt(r: ReceiptData, width = RECEIPT_WIDTH): number[] {
  const p = new EscPos(width);

  p.align("center").size("big").bold(true).line("CLEAN & GO");
  p.size("normal").bold(false).line("Water Refilling Station");
  if (r.branchName) for (const l of wrap(ascii(r.branchName), width)) p.line(l);
  p.line();
  if (r.copyLabel) {
    p.bold(true).line(`*** ${r.copyLabel} ***`).bold(false);
  }

  p.align("left").rule();
  p.pair("Transaction No.", r.docno);
  p.pair("Date", dateTime(r.printedAt));
  if (r.txnDate) p.pair("Txn date", r.txnDate);
  if (r.cashier) p.pair("Cashier", r.cashier);
  p.pair("Type", MODE_LABELS[r.mode]);
  if (r.customerName) {
    if (r.customerCode) p.pair("Customer No.", r.customerCode);
    // Value column sits right of the label; long names/addresses wrap
    // inside it and every line stays right-aligned.
    const label = "Customer Details";
    const valueW = width - label.length - 1;
    const details = wrap(ascii(r.customerName), valueW);
    if (r.customerAddress?.trim()) {
      details.push(...wrap(ascii(r.customerAddress), valueW));
    }
    p.pair(label, details[0]);
    for (const l of details.slice(1)) p.line(l.padStart(width));
  }
  p.rule();

  if (width >= 40) {
    // Table: Item | Qty | Price | Amount, description wraps in its column.
    const qtyW = 5;
    const priceW = 10;
    const amtW = 11;
    const descW = width - qtyW - priceW - amtW;
    const row = (d: string, q: string, pr: string, a: string) =>
      p.line(
        d.padEnd(descW) + q.padStart(qtyW) + pr.padStart(priceW) + a.padStart(amtW),
      );
    p.bold(true);
    row("Item", "Qty", "Price", "Amount");
    p.bold(false).rule();
    for (const item of r.lines) {
      const desc = wrap(ascii(item.desc), descW - 1);
      row(desc[0], String(item.qty), money(item.unit), money(item.qty * item.unit));
      for (const l of desc.slice(1)) p.line(l);
    }
  } else {
    for (const item of r.lines) {
      for (const l of wrap(ascii(item.desc), width)) p.line(l);
      p.pair(`  ${item.qty} x ${money(item.unit)}`, money(item.qty * item.unit));
    }
  }
  p.rule();

  p.bold(true).size("tall").pair("TOTAL", `P ${money(r.total)}`);
  p.size("normal").bold(false);
  p.pair("Payment", r.paymentLabel);
  if (r.payLater) {
    p.pair("Balance due", money(r.total));
  } else if (r.tendered != null) {
    p.pair("Tendered", money(r.tendered));
    if (r.change != null) p.pair("Change", money(r.change));
  }
  p.rule();

  // Filled in by hand at the counter, so leave generous writing space.
  const blank = "_".repeat(Math.min(20, width - 12));
  p.bold(true).line("RETURNED CONTAINER").bold(false);
  p.feed(1.5);
  p.line(`Round   ${blank}`);
  p.feed(1.5);
  p.line(`Slim    ${blank}`);
  p.feed(4);
  p.rule();
  p.align("center").line("Customer Signature");
  p.feed(1);

  p.line("Thank you!").line("Please come again.");
  p.feedAndCut();
  return p.build();
}

export interface ShiftReportItem {
  desc: string;
  code: string;
  qty: number;
  amount: number;
}

export interface ShiftReportSection {
  title: string;
  items: ShiftReportItem[];
}

export interface ShiftReportData {
  printedAt: Date;
  dateLabel: string;
  // Active type/search filters, e.g. "Delivery, "juan"". Null when none.
  filterLabel?: string | null;
  branchName?: string | null;
  cashier?: string | null;
  sections: ShiftReportSection[];
  totals: {
    cashSales: number;
    onlinePayment: number;
    pendingDelivery: number;
    accountReceivable: number;
    totalSales: number;
    count: number;
  };
}

export function buildShiftReport(
  r: ShiftReportData,
  width = RECEIPT_WIDTH,
): number[] {
  const p = new EscPos(width);

  p.align("center").size("big").bold(true).line("SHIFT REPORT");
  p.size("normal").bold(false).line("Clean & Go Water Refilling");
  if (r.branchName) for (const l of wrap(ascii(r.branchName), width)) p.line(l);
  p.line();

  p.align("left").rule();
  p.pair("Date", r.dateLabel);
  if (r.filterLabel) p.pair("Filter", r.filterLabel);
  p.pair("Printed", dateTime(r.printedAt));
  if (r.cashier) p.pair("Cashier", r.cashier);
  p.pair("Txns", String(r.totals.count));
  p.rule();

  // One block per section: product description with total QTY and AMT,
  // product code underneath, then a section subtotal.
  const qtyW = width >= 40 ? 6 : 5;
  const amtW = width >= 40 ? 12 : 10;
  const descW = width - qtyW - amtW;
  const row = (d: string, q: string, a: string) =>
    p.line(d.padEnd(descW) + q.padStart(qtyW) + a.padStart(amtW));

  for (const section of r.sections) {
    p.line();
    p.bold(true);
    const title = wrap(ascii(section.title), descW - 1);
    row(title[0], "QTY", "AMT");
    for (const l of title.slice(1)) p.line(l);
    p.bold(false).rule();
    if (section.items.length === 0) {
      p.line("  (none)");
    } else {
      let qty = 0;
      let amount = 0;
      for (const item of section.items) {
        const desc = wrap(ascii(item.desc), descW - 1);
        row(desc[0], String(item.qty), money(item.amount));
        for (const l of desc.slice(1)) p.line(l);
        p.line(`  ${ascii(item.code)}`);
        qty += item.qty;
        amount += item.amount;
      }
      p.line("-".repeat(width));
      p.bold(true);
      row("Subtotal", String(qty), money(amount));
      p.bold(false);
    }
  }
  p.line().rule();

  p.bold(true).line("SUMMARY").bold(false);
  p.pair("Cash Sales", money(r.totals.cashSales));
  p.pair("Online Payment", money(r.totals.onlinePayment));
  p.pair("Pending Delivery", money(r.totals.pendingDelivery));
  p.pair("Account Receivable", money(r.totals.accountReceivable));
  p.rule();
  p.bold(true).size("tall").pair("TOTAL SALES", `P ${money(r.totals.totalSales)}`);
  p.size("normal").bold(false);
  p.rule();

  p.align("center").line("End of report").line();
  p.feedAndCut();
  return p.build();
}
