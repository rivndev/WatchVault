import { LoadingIndicator } from "@/src/components/LoadingIndicator";
import EpisodeDetails from "@/src/components/Modals/EpisodeDetails";
import WatchedDrawer from "@/src/components/Modals/WatchedDrawer";
import { useSettings } from "@/src/contexts/UtilsProvider";
import { LocalDB } from "@/src/db/DatabaseProvider";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useQuery } from "@tanstack/react-query";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import TvEpisodesList from "./components/TvEpisodesList";
import Header from "./components/TvHeader";
import { apiSeasonDataQuery, seasonDataQuery, upsertTvShow, type TvEpisode } from "./dbApiQueries";

export default function TvSeasonScreen() {
  const { id: idStr, showID, seasonNumber } = useLocalSearchParams();
  const seasonId = Number(idStr);
  const { settings } = useSettings();
  const watchedDrawerRef = useRef<BottomSheetModal>(null);
  const episodeDetailsRef = useRef<BottomSheetModal>(null);
  const [currentEpisode, setCurrentEpisode] = useState<TvEpisode>();

  // TODO: https://github.com/drizzle-team/drizzle-orm/issues/2660
  const { updatedAt: episodesUpdatedAt } = useLiveQuery(LocalDB.query.tvEpisodesInDB.findFirst());
  const { data: localSeasonData, updatedAt: localSeasonUpdatedAt } = useLiveQuery(seasonDataQuery(seasonId), [episodesUpdatedAt]);

  const { data: apiData } = useQuery({
    queryKey: ["apiSeasonData", showID, seasonNumber],
    queryFn: () => apiSeasonDataQuery(showID, seasonNumber, settings.locale),
    // Only fetch from API if we don't have local data
    enabled: !!localSeasonUpdatedAt && !localSeasonData,
  });

  const seasonData = localSeasonData || apiData;

  if (!seasonData) return LoadingIndicator;

  return (
    <SafeAreaView>
      <WatchedDrawer
        drawerRef={watchedDrawerRef}
        releaseDate={currentEpisode?.air_date}
        onSubmit={(selectedDate) =>
          upsertTvShow(selectedDate, { id: showID, isInDB: !!localSeasonData, episodeId: currentEpisode.id }, settings.locale)
        }
        itemData={currentEpisode}
      />
      <EpisodeDetails
        episodeData={{ ...currentEpisode, show_id: showID, season_number: seasonNumber }}
        watchedDrawerRef={watchedDrawerRef}
        drawerRef={episodeDetailsRef}
      />

      <View style={styles.wrapper}>
        <Header seasonData={seasonData} />
        <TvEpisodesList
          episodes={seasonData.episodes}
          openEpisodeDetails={(episode) => {
            setCurrentEpisode(episode);
            episodeDetailsRef.current?.present();
          }}
          markEpisodeWatched={(episode) => {
            setCurrentEpisode(episode);
            watchedDrawerRef.current?.present();
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 10,
  },
});
