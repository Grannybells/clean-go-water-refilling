import ResetOnLeave from "@/components/ResetOnLeave";
import RequireModule from "@/components/RequireModule";
import SalesScreen from "@/screens/SalesScreen";

export default function Sales() {
  return (
    <ResetOnLeave>
      <RequireModule module="water.sales.view">
        <SalesScreen />
      </RequireModule>
    </ResetOnLeave>
  );
}
