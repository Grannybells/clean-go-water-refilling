import RequireModule from "@/components/RequireModule";
import SalesScreen from "@/screens/SalesScreen";

export default function Transaction() {
  return (
    <RequireModule module="water.transaction.view">
      <SalesScreen scope="today" />
    </RequireModule>
  );
}
