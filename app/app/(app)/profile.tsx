import ResetOnLeave from "@/components/ResetOnLeave";
import ProfileScreen from "@/screens/ProfileScreen";

// Open to every signed-in user: no module check.
export default function Profile() {
  return (
    <ResetOnLeave>
      <ProfileScreen />
    </ResetOnLeave>
  );
}
