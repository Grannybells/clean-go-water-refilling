import RequireModule from "@/components/RequireModule";
import ModulesCatalogScreen from "@/screens/ModulesCatalogScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function ModulesRoute() {
  useScreenTitle("Modules");
  return (
    <RequireModule module="settings.modules.view">
      <ModulesCatalogScreen />
    </RequireModule>
  );
}
