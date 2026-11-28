import { createContext, useContext, useState, type ReactNode } from "react";

import { todayISODate } from "@/lib/dates";

type Ctx = {
  txnDate: string;
  setTxnDate: (d: string) => void;
  isBackdated: boolean;
  resetToToday: () => void;
};

const TransactionDateContext = createContext<Ctx | null>(null);

export function TransactionDateProvider({ children }: { children: ReactNode }) {
  const [txnDate, setTxnDate] = useState<string>(todayISODate());
  const isBackdated = txnDate !== todayISODate();
  return (
    <TransactionDateContext.Provider
      value={{
        txnDate,
        setTxnDate,
        isBackdated,
        resetToToday: () => setTxnDate(todayISODate()),
      }}
    >
      {children}
    </TransactionDateContext.Provider>
  );
}

export function useTransactionDate(): Ctx {
  const ctx = useContext(TransactionDateContext);
  if (!ctx) {
    throw new Error(
      "useTransactionDate must be used within TransactionDateProvider",
    );
  }
  return ctx;
}
