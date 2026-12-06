import { RECEIPT_WIDTH } from "./constants";

// Builds an ESC/POS byte stream for 58mm/80mm thermal receipt printers.
// Text is kept to plain ASCII so it prints the same on every code page.

const ESC = 0x1b;
const GS = 0x1d;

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
  mode: "walkin" | "pickup" | "delivery";
  paymentLabel: string;
  payLater: boolean;
  lines: ReceiptLine[];
  total: number;
  tendered?: number | null;
  change?: number | null;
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

  p.align("left").rule();
  p.pair("Ref No.", r.docno);
  p.pair("Date", dateTime(r.printedAt));
  if (r.txnDate) p.pair("Txn date", r.txnDate);
  if (r.cashier) p.pair("Cashier", r.cashier);
  p.pair("Type", MODE_LABELS[r.mode]);
  if (r.customerName) {
    p.line("Customer:");
    for (const l of wrap(ascii(r.customerName), width)) p.line(l);
    if (r.customerCode) p.line(r.customerCode);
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

  p.align("center").line("Thank you!").line("Please come again.");
  p.feedAndCut();
  return p.build();
}

export interface ShiftReportRow {
  docno: string;
  type: "WI" | "PU" | "DL";
  status: string;
  customer: string | null;
  payment: string;
  total: number;
  balance: number;
  balancePaid: boolean;
}

export interface ShiftReportData {
  printedAt: Date;
  dateLabel: string;
  branchName?: string | null;
  cashier?: string | null;
  rows: ShiftReportRow[];
  totals: {
    cashSales: number;
    onlinePayment: number;
    pendingDelivery: number;
    accountReceivable: number;
    totalSales: number;
    count: number;
  };
}

const TYPE_CODE: Record<"WI" | "PU" | "DL", string> = {
  WI: "WI",
  PU: "PU",
  DL: "DL",
};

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
  p.pair("Printed", dateTime(r.printedAt));
  if (r.cashier) p.pair("Cashier", r.cashier);
  p.pair("Txns", String(r.totals.count));
  p.rule();

  if (r.rows.length === 0) {
    p.align("center").line("No transactions today.");
    p.align("left").rule();
  } else {
    const docW = Math.min(9, Math.max(7, Math.floor(width * 0.18)));
    const typeW = 3;
    const payW = 3;
    const amtW = 10;
    const custW = Math.max(6, width - docW - typeW - payW - amtW - 4);
    p.bold(true).line(
      "Doc#".padEnd(docW) +
        " " +
        "T".padEnd(typeW) +
        " " +
        "Customer".padEnd(custW) +
        " " +
        "P".padEnd(payW) +
        " " +
        "Amount".padStart(amtW),
    );
    p.bold(false).rule();
    for (const row of r.rows) {
      const doc = ascii(row.docno).slice(0, docW).padEnd(docW);
      const type = TYPE_CODE[row.type].padEnd(typeW);
      const cust = ascii(row.customer ?? "Walk-in").slice(0, custW).padEnd(custW);
      const pay = ascii(row.payment).slice(0, payW).padEnd(payW);
      const amt = money(row.total).padStart(amtW);
      p.line(`${doc} ${type} ${cust} ${pay} ${amt}`);
      if (!row.balancePaid && row.balance > 0) {
        p.line(
          "".padEnd(docW + 1 + typeW + 1) +
            `Balance: ${money(row.balance)}`.padStart(custW + 1 + payW + 1 + amtW),
        );
      }
    }
    p.rule();
  }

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
