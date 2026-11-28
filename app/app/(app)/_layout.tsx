import { Drawer } from "expo-router/drawer";

import DrawerContent from "@/components/DrawerContent";
import HeaderClock from "@/components/HeaderClock";
import { TransactionDateProvider } from "@/context/TransactionDateContext";

export default function AppLayout() {
  return (
    <TransactionDateProvider>
    <Drawer
      drawerContent={(props) => {
        const Content = DrawerContent as unknown as React.ComponentType<any>;
        return <Content {...props} />;
      }}
      screenOptions={{
        headerTintColor: "#0f172a",
        headerStyle: { backgroundColor: "#eef7ff" },
        headerTitleStyle: { fontWeight: "600" },
        headerRight: () => <HeaderClock />,
        drawerType: "front",
        drawerStyle: { width: 280, backgroundColor: "#ffffff" },
      }}
    >
      <Drawer.Screen name="index" options={{ title: "Home" }} />
      <Drawer.Screen name="pos" options={{ title: "Point of Sales" }} />
      <Drawer.Screen name="customer" options={{ title: "Customers" }} />
      <Drawer.Screen name="sales" options={{ title: "Sales" }} />
      <Drawer.Screen name="transaction" options={{ title: "Transactions" }} />
      <Drawer.Screen name="soa" options={{ title: "Statement of Accounts" }} />
      <Drawer.Screen name="users" options={{ title: "Users" }} />
      <Drawer.Screen name="settings" options={{ title: "Settings" }} />
    </Drawer>
    </TransactionDateProvider>
  );
}
