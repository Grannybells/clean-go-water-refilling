import RequireModule from "@/components/RequireModule";
import RolesScreen from "@/screens/RolesScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function RolesRoute() {
  useScreenTitle("Roles");
  return (
    <RequireModule module="settings.roles.view">
      <RolesScreen />
    </RequireModule>
  );
}
