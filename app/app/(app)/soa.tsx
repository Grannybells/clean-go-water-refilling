import RequireModule from "@/components/RequireModule";
import SoaScreen from "@/screens/SoaScreen";

export default function Soa() {
  return (
    <RequireModule module="water.soa.view">
      <SoaScreen />
    </RequireModule>
  );
}
