import RequireModule from "@/components/RequireModule";
import ModuleGroupsScreen from "@/screens/ModuleGroupsScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function GroupsRoute() {
  useScreenTitle("Groups");
  return (
    <RequireModule module="settings.groups.view">
      <ModuleGroupsScreen />
    </RequireModule>
  );
}
