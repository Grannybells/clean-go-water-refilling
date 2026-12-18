import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import UserProfileEditModal from "@/components/UserProfileEditModal";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/dates";
import { changeOwnPassword } from "@/lib/users";

const MIN_PASSWORD = 6;

function roleStyle(role: string): { bg: string; fg: string } {
  switch (role) {
    case "owner":
      return { bg: "bg-amber-100", fg: "text-amber-800" };
    case "admin":
      return { bg: "bg-brand-100", fg: "text-brand-700" };
    case "operator":
      return { bg: "bg-emerald-100", fg: "text-emerald-800" };
    default:
      return { bg: "bg-slate-200", fg: "text-slate-700" };
  }
}

function initials(first: string, last: string, email: string): string {
  const a = first?.[0] ?? "";
  const b = last?.[0] ?? "";
  return (a + b || email[0] || "?").toUpperCase();
}

function capitalize(v: string | null): string | null {
  return v ? v.charAt(0).toUpperCase() + v.slice(1) : null;
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  value: string | null;
}) {
  return (
    <View className="flex-row items-center border-b border-slate-100 py-3">
      <Ionicons name={icon} size={18} color="#64748b" />
      <Text className="ml-3 w-28 text-sm text-slate-500">{label}</Text>
      <Text
        className={`flex-1 text-right text-sm font-medium ${
          value ? "text-slate-900" : "text-slate-400"
        }`}
      >
        {value || "Not set"}
      </Text>
    </View>
  );
}

function PasswordField({
  label,
  value,
  onChangeText,
  visible,
  editable,
  error,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  visible: boolean;
  editable: boolean;
  error?: string | null;
}) {
  return (
    <View className="mt-3">
      <Text className="mb-1 text-sm font-medium text-slate-700">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        editable={editable}
        className={`rounded-xl border px-4 py-3 text-base text-slate-900 ${
          error ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50"
        }`}
      />
      {error ? (
        <Text className="mt-1 text-xs text-red-600">{error}</Text>
      ) : null}
    </View>
  );
}

export default function ProfileScreen() {
  const { user, refresh } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [changing, setChanging] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwNotice, setPwNotice] = useState<string | null>(null);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleProfileSaved() {
    await refresh();
    setProfileNotice("Profile updated.");
  }

  function editPassword(setter: (v: string) => void) {
    return (v: string) => {
      setPwNotice(null);
      setPwError(null);
      setter(v);
    };
  }

  const nextError =
    next.length > 0 && next.length < MIN_PASSWORD
      ? `At least ${MIN_PASSWORD} characters.`
      : next.length > 0 && next === current
        ? "Must be different from your current password."
        : null;
  const confirmError =
    confirm.length > 0 && confirm !== next ? "Passwords do not match." : null;
  const canChange =
    !changing &&
    current.length > 0 &&
    next.length >= MIN_PASSWORD &&
    next !== current &&
    confirm === next;

  async function handleChangePassword() {
    if (!canChange) return;
    setChanging(true);
    setPwError(null);
    setPwNotice(null);
    try {
      await changeOwnPassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setShowPasswords(false);
      setPwNotice("Password changed. Use your new password next time you log in.");
    } catch (err) {
      setPwError(
        err instanceof ApiError ? err.message : "Could not change password.",
      );
    } finally {
      setChanging(false);
    }
  }

  if (!user) {
    return (
      <View className="flex-1 items-center justify-center bg-brand-50">
        <ActivityIndicator />
      </View>
    );
  }

  const role = roleStyle(user.role);

  return (
    <View className="flex-1 bg-brand-50">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        <View className="w-full max-w-2xl self-center">
          {/* Identity */}
          <View className="items-center rounded-2xl bg-white p-6 shadow-sm">
            <View className="h-20 w-20 items-center justify-center rounded-full bg-brand-100">
              <Text className="text-2xl font-bold text-brand-700">
                {initials(user.first_name, user.last_name, user.email)}
              </Text>
            </View>
            <Text className="mt-3 text-xl font-bold text-slate-900">
              {user.first_name} {user.last_name}
            </Text>
            <Text className="mt-0.5 text-sm text-slate-500">{user.email}</Text>
            <View className={`mt-3 rounded-full px-3 py-1 ${role.bg}`}>
              <Text
                className={`text-xs font-semibold uppercase tracking-wide ${role.fg}`}
              >
                {user.role}
              </Text>
            </View>
          </View>

          {/* Personal information */}
          <View className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
            <View className="mb-1 flex-row items-center justify-between">
              <Text className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Personal information
              </Text>
              <Pressable
                onPress={() => {
                  setProfileNotice(null);
                  setEditOpen(true);
                }}
                hitSlop={8}
                className="flex-row items-center rounded-lg border border-brand-100 bg-brand-50 px-3 py-1.5 active:bg-brand-100"
              >
                <Ionicons name="create-outline" size={14} color="#1858b8" />
                <Text className="ml-1 text-xs font-semibold text-brand-700">
                  Edit
                </Text>
              </Pressable>
            </View>

            {profileNotice ? (
              <View className="mt-2 flex-row items-center rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <Ionicons name="checkmark-circle" size={18} color="#047857" />
                <Text className="ml-2 text-sm font-medium text-emerald-700">
                  {profileNotice}
                </Text>
              </View>
            ) : null}

            <InfoRow icon="person-outline" label="First name" value={user.first_name} />
            <InfoRow icon="person-outline" label="Last name" value={user.last_name} />
            <InfoRow icon="mail-outline" label="Email" value={user.email} />
            <InfoRow icon="call-outline" label="Phone" value={user.phone} />
            <InfoRow icon="home-outline" label="Address" value={user.address} />
            <InfoRow
              icon="calendar-outline"
              label="Birth date"
              value={formatDate(user.birth_date) || null}
            />
            <InfoRow
              icon="male-female-outline"
              label="Gender"
              value={capitalize(user.gender)}
            />
            <InfoRow
              icon="time-outline"
              label="Member since"
              value={formatDate(user.created_at) || null}
            />
            <Text className="mt-3 text-xs text-slate-400">
              Last updated {formatDateTime(user.updated_at) || "—"}
            </Text>
          </View>

          {/* Change password */}
          <View className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Change password
              </Text>
              <Pressable
                onPress={() => setShowPasswords((s) => !s)}
                hitSlop={8}
                className="flex-row items-center rounded-lg px-2 py-1 active:bg-slate-100"
              >
                <Ionicons
                  name={showPasswords ? "eye-off-outline" : "eye-outline"}
                  size={16}
                  color="#475569"
                />
                <Text className="ml-1 text-xs font-medium text-slate-600">
                  {showPasswords ? "Hide" : "Show"}
                </Text>
              </Pressable>
            </View>

            <PasswordField
              label="Current password"
              value={current}
              onChangeText={editPassword(setCurrent)}
              visible={showPasswords}
              editable={!changing}
            />
            <PasswordField
              label="New password"
              value={next}
              onChangeText={editPassword(setNext)}
              visible={showPasswords}
              editable={!changing}
              error={nextError}
            />
            <PasswordField
              label="Confirm new password"
              value={confirm}
              onChangeText={editPassword(setConfirm)}
              visible={showPasswords}
              editable={!changing}
              error={confirmError}
            />

            {pwError ? (
              <View className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
                <Text className="text-sm text-red-700">{pwError}</Text>
              </View>
            ) : null}
            {pwNotice ? (
              <View className="mt-4 flex-row items-center rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <Ionicons name="checkmark-circle" size={18} color="#047857" />
                <Text className="ml-2 flex-1 text-sm font-medium text-emerald-700">
                  {pwNotice}
                </Text>
              </View>
            ) : null}

            <Pressable
              onPress={handleChangePassword}
              disabled={!canChange}
              className={`mt-4 flex-row items-center justify-center rounded-xl px-4 py-3 ${
                canChange ? "bg-brand-600 active:bg-brand-700" : "bg-brand-500/50"
              }`}
            >
              {changing ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="key-outline" size={18} color="#ffffff" />
                  <Text className="ml-2 text-base font-semibold text-white">
                    Change password
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </ScrollView>

      <UserProfileEditModal
        visible={editOpen}
        user={user}
        isSelf
        onClose={() => setEditOpen(false)}
        onSaved={() => void handleProfileSaved()}
      />
    </View>
  );
}
