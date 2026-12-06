import RequireModule from "@/components/RequireModule";
import BranchesScreen from "@/screens/BranchesScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function BranchesRoute() {
  useScreenTitle("Branches");
  return (
    <RequireModule module="settings.branches.view">
      <BranchesScreen />
    </RequireModule>
  );
}
