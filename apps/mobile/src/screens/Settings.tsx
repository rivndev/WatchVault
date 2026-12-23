import { ChooseTheme, ThemeList } from "@/src/constants/themes";
import { useSettings } from "@/src/contexts/UtilsProvider";
import { useQuery } from "@tanstack/react-query";
import { applicationName, nativeApplicationVersion } from "expo-application";
import { parseResponse } from "hono/client";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Dropdown } from "react-native-element-dropdown";
import { tmdbClient } from "../utils/apiClient";
import { syncCatalog } from "../utils/catalogSync";

export default function SettingsScreen() {
  const { settings, updateSettings } = useSettings();
  const { colors } = settings.theme;
  const [selectedRegion, setSelectedRegion] = useState(settings.region);
  const themes = ThemeList();
  const [selectedTheme, setSelectedTheme] = useState(settings.theme_name);
  const [syncStatus, setSyncStatus] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);

  const handleSync = async () => {
    setIsSyncing(true);
    setSyncStatus("Syncing catalog...");

    try {
      const result = await syncCatalog(settings.locale);
      setSyncStatus(`Catalog is up to date. Refreshed ${result.updated}; unavailable items kept locally: ${result.unavailable}.`);
    } catch (error) {
      setSyncStatus(`Catalog sync failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const { data: regions } = useQuery({
    queryKey: ["regions"],
    queryFn: () =>
      parseResponse(
        tmdbClient.configuration.regions.$get({
          query: {
            language: settings.locale,
          },
        }),
      ),
  });

  useEffect(() => {
    updateSettings({ ...settings, region: selectedRegion, theme: ChooseTheme(selectedTheme), theme_name: selectedTheme });
  }, [selectedRegion, settings, updateSettings, selectedTheme]);

  return (
    <View style={styles.container}>
      <View>
        <Text style={[styles.label, { color: colors.primary }]}>Catalog sync</Text>
        <Pressable
          accessibilityRole="button"
          disabled={isSyncing}
          onPress={() => void handleSync()}
          style={[styles.syncButton, { backgroundColor: colors.primary, opacity: isSyncing ? 0.6 : 1 }]}
        >
          <Text style={[styles.syncButtonText, { color: colors.background }]}>{isSyncing ? "Syncing..." : "Sync now"}</Text>
        </Pressable>
        {syncStatus ? <Text style={[styles.helperText, { color: colors.textSecondary }]}>{syncStatus}</Text> : null}
      </View>
      <View>
        <Text style={[styles.label, { color: colors.primary }]}>Region</Text>
        <Dropdown
          style={[styles.dropdown, { borderBottomColor: colors.textSecondary }]}
          selectedTextStyle={[styles.selectedText, { color: colors.text }]}
          itemTextStyle={{ color: colors.text }}
          placeholderStyle={{ color: colors.textSecondary }}
          inputSearchStyle={[styles.searchInput, { backgroundColor: colors.border, color: colors.text }]}
          iconStyle={[styles.iconStyle, { tintColor: colors.primary }]}
          containerStyle={{
            backgroundColor: colors.background,
            borderColor: colors.border,
          }}
          activeColor="transparent"
          search
          maxHeight={300}
          value={selectedRegion}
          data={regions?.results || []}
          valueField="iso_3166_1"
          labelField="english_name"
          placeholder="Select region"
          searchPlaceholder="Search..."
          onChange={(item) => {
            setSelectedRegion(item.iso_3166_1);
          }}
        />
        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
          Used to determine the the availability of movies and shows in your region.
        </Text>
      </View>

      <View>
        <Text style={[styles.label, { color: colors.primary }]}>Theme</Text>
        <Dropdown
          style={[styles.dropdown, { borderBottomColor: colors.textSecondary }]}
          selectedTextStyle={[styles.selectedText, { color: colors.text }]}
          itemTextStyle={{ color: colors.text }}
          placeholderStyle={{ color: colors.textSecondary }}
          inputSearchStyle={[styles.searchInput, { backgroundColor: colors.border, color: colors.text }]}
          iconStyle={[styles.iconStyle, { tintColor: colors.primary }]}
          containerStyle={{
            backgroundColor: colors.background,
            borderColor: colors.border,
          }}
          activeColor="transparent"
          search
          maxHeight={300}
          value={selectedTheme}
          data={themes}
          valueField="value"
          labelField="label"
          placeholder="Select theme"
          searchPlaceholder="Search..."
          onChange={(item) => {
            setSelectedTheme(item.value);
          }}
        />
      </View>

      <View style={{ alignItems: "center", marginTop: 30 }}>
        <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
          {applicationName} v{nativeApplicationVersion}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 10,
  },
  label: {
    fontWeight: "500",
  },
  dropdown: {
    height: 50,
    borderBottomWidth: 0.5,
  },
  selectedText: {
    marginLeft: 8,
    fontWeight: "500",
  },
  searchInput: {
    height: 40,
    borderColor: "transparent",
    borderRadius: 5,
    marginHorizontal: 8,
  },
  iconStyle: {
    width: 20,
    height: 20,
  },
  helperText: {
    fontSize: 12,
    marginTop: 10,
  },
  syncButton: {
    alignItems: "center",
    borderRadius: 6,
    marginTop: 8,
    paddingVertical: 10,
  },
  syncButtonText: {
    fontWeight: "600",
  },
});
