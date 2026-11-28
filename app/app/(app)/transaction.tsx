import RequireModule from "@/components/RequireModule";
import TransactionScreen from "@/screens/TransactionScreen";

export default function Transaction() {
  return (
    <RequireModule module="water.transaction.view">
      <TransactionScreen />
    </RequireModule>
  );
}
