import RequireModule from "@/components/RequireModule";
import SoaScreen from "@/screens/SoaScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function Soa() {
  useScreenTitle("Statement of Accounts");
  return (
    <RequireModule module="water.soa.view">
      <SoaScreen />
    </RequireModule>
  );
}
