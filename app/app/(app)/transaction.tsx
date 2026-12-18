import ResetOnLeave from "@/components/ResetOnLeave";
import RequireModule from "@/components/RequireModule";
import TransactionScreen from "@/screens/TransactionScreen";

export default function Transaction() {
  return (
    <ResetOnLeave>
      <RequireModule module="water.transaction.view">
        <TransactionScreen />
      </RequireModule>
    </ResetOnLeave>
  );
}
