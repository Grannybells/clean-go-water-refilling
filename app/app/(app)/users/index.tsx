import RequireModule from "@/components/RequireModule";
import UsersScreen from "@/screens/UsersScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function UsersRoute() {
  useScreenTitle("Users");
  return (
    <RequireModule module="users.view">
      <UsersScreen />
    </RequireModule>
  );
}
