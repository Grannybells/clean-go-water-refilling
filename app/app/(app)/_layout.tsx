import { Drawer } from "expo-router/drawer";
import { View } from "react-native";

import DrawerContent from "@/components/DrawerContent";
import KeyboardHost from "@/components/CustomKeyboard/KeyboardHost";
import { KeyboardProvider } from "@/components/CustomKeyboard/KeyboardContext";
import { TransactionDateProvider } from "@/context/TransactionDateContext";

export default function AppLayout() {
  return (
    <TransactionDateProvider>
    <KeyboardProvider>
    <View style={{ flex: 1 }}>
    <Drawer
      drawerContent={(props) => {
        const Content = DrawerContent as unknown as React.ComponentType<any>;
        return <Content {...props} />;
      }}
      screenOptions={{
        headerTintColor: "#0f172a",
        headerStyle: { backgroundColor: "#eef7ff" },
        headerTitleStyle: { fontWeight: "600" },
        drawerType: "front",
        drawerStyle: { width: 280, backgroundColor: "#ffffff" },
      }}
    >
      <Drawer.Screen name="index" options={{ title: "Home" }} />
      <Drawer.Screen name="pos" options={{ title: "Point of Sales" }} />
      <Drawer.Screen name="customer" options={{ title: "Customers" }} />
      <Drawer.Screen name="sales" options={{ title: "Sales" }} />
      <Drawer.Screen name="transaction" options={{ title: "Transactions" }} />
      <Drawer.Screen
        name="soa"
        options={{ title: "Statement of Accounts", popToTopOnBlur: true }}
      />
      <Drawer.Screen
        name="users"
        options={{ title: "Users", popToTopOnBlur: true }}
      />
      <Drawer.Screen
        name="settings"
        options={{ title: "Settings", popToTopOnBlur: true }}
      />
      <Drawer.Screen name="setup" options={{ title: "Setup" }} />
      <Drawer.Screen name="profile" options={{ title: "Profile" }} />
    </Drawer>
    <KeyboardHost />
    </View>
    </KeyboardProvider>
    </TransactionDateProvider>
  );
}
