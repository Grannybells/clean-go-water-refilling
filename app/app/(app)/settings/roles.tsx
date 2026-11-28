import RequireModule from "@/components/RequireModule";
import RolesScreen from "@/screens/RolesScreen";

export default function RolesRoute() {
  return (
    <RequireModule module="settings.roles.view">
      <RolesScreen />
    </RequireModule>
  );
}
