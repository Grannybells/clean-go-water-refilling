import RequireModule from "@/components/RequireModule";
import SoaDetailScreen from "@/screens/SoaDetailScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function SoaDetailRoute() {
  useScreenTitle("Statement of Account");
  return (
    <RequireModule module="water.soa.view">
      <SoaDetailScreen />
    </RequireModule>
  );
}
