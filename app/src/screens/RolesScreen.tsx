import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";
import { useRefreshOnFocus } from "@/lib/useRefreshOnFocus";
import {
  createRole,
  deleteRole,
  listRoles,
  updateRole,
  type Role,
} from "@/lib/roles";

const NAME_RE = /^[a-z0-9_-]{1,50}$/;

const COLS = {
  name: 1.6,
  description: 3.0,
  users: 0.9,
};

export default function RolesScreen() {
  const { hasModule } = useAuth();
  const canCreate = hasModule("settings.roles.create");
  const canEdit = hasModule("settings.roles.edit");
  const canDelete = hasModule("settings.roles.delete");

  const [rows, setRows] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Role | null>(null);
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await listRoles());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load roles.");
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  useRefreshOnFocus(load);

  async function handleRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function openCreate() {
    setEditing(null);
    setFormName("");
    setFormDescription("");
    setFormError(null);
    setConfirmDelete(false);
    setModalOpen(true);
  }

  function openEdit(role: Role) {
    setEditing(role);
    setFormName(role.role_name);
    setFormDescription(role.description ?? "");
    setFormError(null);
    setConfirmDelete(false);
    setModalOpen(true);
  }

  async function handleSave() {
    if (saving) return;
    setFormError(null);
    if (!editing) {
      if (!NAME_RE.test(formName)) {
        setFormError(
          "Name: 1–50 chars, lowercase letters/digits/underscore/hyphen only.",
        );
        return;
      }
    }
    setSaving(true);
    try {
      const saved = editing
        ? await updateRole(editing.role_name, formDescription || null)
        : await createRole(formName, formDescription || null);
      setRows((prev) => {
        const idx = prev.findIndex((r) => r.role_name === saved.role_name);
        if (idx === -1) return [saved, ...prev];
        const next = prev.slice();
        next[idx] = saved;
        return next;
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editing || saving) return;
    setSaving(true);
    setFormError(null);
    try {
      await deleteRole(editing.role_name);
      setRows((prev) => prev.filter((r) => r.role_name !== editing.role_name));
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not delete.");
    } finally {
      setSaving(false);
    }
  }

  const totals = useMemo(
    () => ({
      count: rows.length,
      users: rows.reduce((sum, r) => sum + (Number(r.user_count) || 0), 0),
    }),
    [rows],
  );

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-brand-50">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-brand-50">
      <View className="border-b border-slate-200 bg-white px-4 py-3">
        <Text className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Roles
        </Text>
        <Text className="text-sm text-slate-700">
          {totals.count} role{totals.count === 1 ? "" : "s"} · {totals.users}{" "}
          user{totals.users === 1 ? "" : "s"}
        </Text>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.role_name}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        ListHeaderComponent={
          <View>
            {error ? (
              <View className="m-3 rounded-xl border border-red-200 bg-red-50 p-3">
                <Text className="text-sm text-red-700">{error}</Text>
              </View>
            ) : null}
            <View className="flex-row border-b border-slate-200 bg-slate-100 px-3 py-2">
              <Text
                style={{ flex: COLS.name }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Name
              </Text>
              <Text
                style={{ flex: COLS.description }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Description
              </Text>
              <Text
                style={{ flex: COLS.users }}
                className="text-right text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Users
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View className="mt-16 items-center">
            <Ionicons name="shield-outline" size={40} color="#94a3b8" />
            <Text className="mt-2 text-sm text-slate-500">No roles yet.</Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const zebra = index % 2 === 0 ? "bg-white" : "bg-slate-50";
          return (
            <Pressable
              onPress={() =>
                canEdit || canDelete ? openEdit(item) : undefined
              }
              className={`flex-row items-center border-b border-slate-100 px-3 py-2.5 active:bg-brand-50 ${zebra}`}
            >
              <Text
                style={{ flex: COLS.name }}
                className="pr-2 text-sm font-semibold text-slate-900"
                numberOfLines={1}
              >
                {item.role_name}
              </Text>
              <Text
                style={{ flex: COLS.description }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {item.description ?? "—"}
              </Text>
              <Text
                style={{ flex: COLS.users }}
                className="text-right text-sm font-semibold text-slate-700"
                numberOfLines={1}
              >
                {item.user_count}
              </Text>
            </Pressable>
          );
        }}
      />

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!saving) setModalOpen(false);
        }}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-md rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-slate-900">
                {editing ? editing.role_name : "New role"}
              </Text>
              <Pressable
                onPress={() => !saving && setModalOpen(false)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            {!editing ? (
              <>
                <Text className="mb-1 mt-4 text-sm font-medium text-slate-700">
                  Name
                </Text>
                <TextInput
                  value={formName}
                  onChangeText={setFormName}
                  editable={!saving}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="cashier"
                  maxLength={50}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900"
                />
                <Text className="mt-1 text-[11px] text-slate-500">
                  Lowercase letters, digits, underscore, hyphen.
                </Text>
              </>
            ) : null}

            <Text className="mb-1 mt-4 text-sm font-medium text-slate-700">
              Description <Text className="text-slate-400">(optional)</Text>
            </Text>
            <TextInput
              value={formDescription}
              onChangeText={setFormDescription}
              editable={!saving && (editing ? canEdit : canCreate)}
              multiline
              placeholder="Front-of-house cashier"
              className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900"
            />

            {formError ? (
              <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
                <Text className="text-xs text-red-700">{formError}</Text>
              </View>
            ) : null}

            <View className="mt-5 flex-row gap-3">
              {editing && canDelete ? (
                confirmDelete ? (
                  <Pressable
                    onPress={() => void handleDelete()}
                    disabled={saving}
                    className="flex-1 rounded-xl bg-red-600 px-4 py-3 active:bg-red-700"
                  >
                    <Text className="text-center text-sm font-semibold text-white">
                      Confirm delete
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => setConfirmDelete(true)}
                    disabled={saving}
                    className="flex-1 rounded-xl border border-red-200 bg-red-50 px-4 py-3 active:bg-red-100"
                  >
                    <Text className="text-center text-sm font-semibold text-red-700">
                      Delete
                    </Text>
                  </Pressable>
                )
              ) : (
                <Pressable
                  onPress={() => setModalOpen(false)}
                  disabled={saving}
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 active:bg-slate-50"
                >
                  <Text className="text-center text-sm font-semibold text-slate-700">
                    Cancel
                  </Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => void handleSave()}
                disabled={saving || (editing ? !canEdit : !canCreate)}
                className={`flex-1 rounded-xl px-4 py-3 ${
                  saving || (editing ? !canEdit : !canCreate)
                    ? "bg-brand-500/50"
                    : "bg-brand-600 active:bg-brand-700"
                }`}
              >
                {saving ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text className="text-center text-sm font-semibold text-white">
                    {editing ? "Save" : "Create"}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {canCreate ? (
        <Pressable
          onPress={openCreate}
          className="absolute bottom-6 right-6 h-14 w-14 items-center justify-center rounded-full bg-brand-600 shadow-lg active:bg-brand-700"
          style={{
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.2,
            shadowRadius: 6,
            elevation: 6,
          }}
        >
          <Ionicons name="add" size={28} color="#ffffff" />
        </Pressable>
      ) : null}
    </View>
  );
}
