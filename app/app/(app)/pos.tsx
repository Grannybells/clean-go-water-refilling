import RequireModule from "@/components/RequireModule";
import PosScreen from "@/screens/PosScreen";

export default function PosRoute() {
  return (
    <RequireModule module="water.pos.view">
      <PosScreen />
    </RequireModule>
  );
}
