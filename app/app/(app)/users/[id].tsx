import RequireModule from "@/components/RequireModule";
import UserDetailScreen from "@/screens/UserDetailScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function UserDetailRoute() {
  useScreenTitle("User Details");
  return (
    <RequireModule module="users.view">
      <UserDetailScreen />
    </RequireModule>
  );
}
