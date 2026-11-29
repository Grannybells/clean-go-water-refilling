export const TYPE_LABEL: Record<string, string> = {
  WI: "Walk-in",
  PU: "Pickup",
  DL: "Delivery",
};

export const STATUS_LABEL: Record<string, string> = {
  C: "Closed",
  P: "Pending",
  D: "Delivered",
};

export const BALANCE_LABEL: Record<string, string> = {
  PD: "Paid",
  UP: "Unpaid",
};

export const PAY_LABEL: Record<string, string> = {
  CS: "Cash",
  QR: "QR.PH",
  GC: "GCash",
  CH: "Charge",
};

export const COLS = {
  date: 1.5,
  doc: 1.5,
  customer: 2.0,
  type: 0.9,
  status: 1.1,
  paid: 1.0,
  pay: 0.9,
  balance: 1.2,
  amount: 1.3,
};

export function statusClasses(status: string): string {
  switch (status) {
    case "C":
      return "bg-emerald-100 text-emerald-700";
    case "P":
      return "bg-amber-100 text-amber-700";
    case "D":
      return "bg-sky-100 text-sky-700";
    default:
      return "bg-slate-100 text-slate-700";
  }
}
