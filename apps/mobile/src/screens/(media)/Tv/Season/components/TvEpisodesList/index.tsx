import { LocalDB } from "@/src/db/DatabaseProvider";
import { tvEpisodesInDB } from "@/src/db/schema";
import { FlashList } from "@shopify/flash-list";
import { eq } from "drizzle-orm";
import { StyleSheet, View } from "react-native";
import TvEpisodeItem from "./TvEpisodeItem";

type Episode = {
  id: number;
  episode_number: number;
  name: string;
  vote_average: number | null;
  air_date: string;
  watched_date?: string | null;
};

type TvEpisodesListProps = {
  episodes: Episode[];
  openEpisodeDetails: (episode: Episode) => void;
  markEpisodeWatched: (episode: Episode) => void;
};

export default function TvEpisodesList({ episodes, openEpisodeDetails, markEpisodeWatched }: TvEpisodesListProps) {
  const handleCheckboxPress = async (episode: Episode, uncheck: boolean) => {
    // Delete watched date
    if (uncheck) {
      await LocalDB.update(tvEpisodesInDB).set({ watched_date: null }).where(eq(tvEpisodesInDB.id, episode.id));
    } else {
      markEpisodeWatched(episode);
    }
  };

  const renderItem = ({ item }: { item: Episode }) => {
    const isChecked = "watched_date" in item ? item.watched_date !== null : false;

    return (
      <TvEpisodeItem
        episode_number={item.episode_number}
        name={item.name}
        vote_average={item.vote_average}
        isChecked={isChecked}
        onEpisodePress={() => openEpisodeDetails(item)}
        onCheckboxPress={() => handleCheckboxPress(item, isChecked)}
      />
    );
  };

  return (
    <View style={styles.listContainer}>
      <FlashList contentContainerStyle={{ paddingBottom: 200 }} data={episodes} renderItem={renderItem} showsVerticalScrollIndicator={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  listContainer: {
    height: "100%",
  },
});
