import ResetOnLeave from "@/components/ResetOnLeave";
import RequireModule from "@/components/RequireModule";
import CustomersScreen from "@/screens/CustomersScreen";

export default function Customer() {
  return (
    <ResetOnLeave>
      <RequireModule module="customer.view">
        <CustomersScreen />
      </RequireModule>
    </ResetOnLeave>
  );
}
