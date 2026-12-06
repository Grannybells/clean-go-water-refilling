import RequireModule from "@/components/RequireModule";
import SoaDetailScreen from "@/screens/SoaDetailScreen";

export default function SoaDetailRoute() {
  return (
    <RequireModule module="water.soa.view">
      <SoaDetailScreen />
    </RequireModule>
  );
}
