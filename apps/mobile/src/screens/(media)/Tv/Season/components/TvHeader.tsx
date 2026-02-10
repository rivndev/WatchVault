import { useSettings } from "@/src/contexts/UtilsProvider";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type SeasonDataProps = {
  seasonData: {
    name: string;
    watched_episodes?: number;
    episode_count: number;
  };
};

export default function Header({ seasonData }: SeasonDataProps) {
  const { colors } = useSettings().settings.theme;
  const [isWatched, setIsWatched] = useState(false);

  return (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={24} color={colors.textHeading} />
      </Pressable>
      <Text style={[styles.seasonTitle, { color: colors.textHeading }]}>{seasonData.name}</Text>
      <Text style={[styles.episodeProgress, { color: colors.textSecondary }]}>
        {seasonData.watched_episodes || 0}/{seasonData.episode_count} ({seasonData.episode_count - (seasonData.watched_episodes || 0)} left)
      </Text>
      <Pressable
        role="checkbox"
        aria-checked={isWatched}
        style={[styles.checkbox, isWatched ? { backgroundColor: colors.primary } : { borderColor: colors.textSecondary }]}
        onPress={() => setIsWatched((prevIsWatched) => !prevIsWatched)}
      >
        {isWatched && <Ionicons name="checkmark" size={20} color="white" />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 20,
  },
  seasonTitle: {
    fontSize: 18,
    fontWeight: "500",
    marginLeft: 15,
  },
  episodeProgress: {
    fontSize: 12,
    marginLeft: "auto",
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1,
    backgroundColor: "transparent",
    marginLeft: 5,
  },
});
