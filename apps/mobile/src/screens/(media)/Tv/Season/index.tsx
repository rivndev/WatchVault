import { LoadingIndicator } from "@/src/components/LoadingIndicator";
import EpisodeDetails from "@/src/components/Modals/EpisodeDetails";
import WatchedDrawer from "@/src/components/Modals/WatchedDrawer";
import { useSettings } from "@/src/contexts/UtilsProvider";
import { LocalDB } from "@/src/db/DatabaseProvider";
import { tvEpisodesInDB, tvInDB, tvSeasonsInDB, tvToGenres } from "@/src/db/schema";
import { tmdbClient } from "@/src/utils/apiClient";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { FlashList } from "@shopify/flash-list";
import { useQuery } from "@tanstack/react-query";
import { and, eq, isNotNull } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useLocalSearchParams } from "expo-router";
import { parseResponse } from "hono/client";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import TvEpisodeItem from "./components/TvEpisodeItem";
import Header from "./components/TvHeader";

export default function TvSeasonScreen() {
  const { id: idStr, showID, seasonNumber } = useLocalSearchParams();
  const id = Number(idStr);
  const { settings } = useSettings();
  const { colors } = settings.theme;
  const watchedDrawerRef = useRef<BottomSheetModal>(null);
  const episodeDetailsRef = useRef<BottomSheetModal>(null);
  const [currentEpisode, setCurrentEpisode] = useState();

  // TODO: https://github.com/drizzle-team/drizzle-orm/issues/2660
  const { updatedAt: episodesUpdatedAt } = useLiveQuery(LocalDB.query.tvEpisodesInDB.findFirst());

  const localSeasonData = useLiveQuery(
    LocalDB.query.tvSeasonsInDB.findFirst({
      with: {
        episodes: {
          orderBy: {
            episode_number: "asc",
          },
        },
      },
      extras: {
        watched_episodes: (t) => LocalDB.$count(tvEpisodesInDB, and(eq(tvEpisodesInDB.season_id, t.id), isNotNull(tvEpisodesInDB.watched_date))),
        episode_count: (t) => LocalDB.$count(tvEpisodesInDB, eq(tvEpisodesInDB.season_id, t.id)),
      },
      where: { id },
    }),
    [episodesUpdatedAt],
  ).data;

  const { data: apiData } = useQuery({
    queryKey: ["apiSeasonData", showID, seasonNumber],
    queryFn: () =>
      parseResponse(
        tmdbClient.tv[":id"].season[":seasonNumber"].$get({
          param: {
            id: showID.toString(),
            seasonNumber: seasonNumber.toString(),
          },
          query: {
            language: settings.locale,
          },
        }),
      ),
  });

  const seasonData = localSeasonData || apiData;

  if (!seasonData) return LoadingIndicator;

  const handleCheckboxPress = async (episode: (typeof seasonData.episodes)[0], uncheck: boolean) => {
    // Delete watched date
    if (uncheck) {
      await LocalDB.update(tvEpisodesInDB).set({ watched_date: null }).where(eq(tvEpisodesInDB.id, episode.id));
    } else {
      setCurrentEpisode(episode);
      watchedDrawerRef.current?.present();
    }
  };

  const handleUpsert = async (selectedDate: string, data?: { [key: string]: any }) => {
    if (!currentEpisode) return; // TODO - improve

    // In DB - just update
    if (localSeasonData) {
      await LocalDB.update(tvEpisodesInDB).set({ watched_date: selectedDate }).where(eq(tvEpisodesInDB.id, currentEpisode.id));
    } else {
      // Add show to db
      // Add TV Series
      const tv = await parseResponse(
        tmdbClient.tv[":id"]["to-local-db"].$get({
          param: {
            id: showID.toString(),
          },
          query: {
            language: settings.locale,
          },
        }),
      );

      if (!tv) return;

      await LocalDB.insert(tvInDB).values({
        id: tv.id,
        name: tv.name,
        poster_path: tv.poster_path,
        backdrop_path: tv.backdrop_path,
        first_air_date: tv.first_air_date,
        overview: tv.overview,
      });

      // Add genres associated with TV show
      await LocalDB.insert(tvToGenres).values(tv.genres.map((genre) => ({ show_id: tv.id, genre_id: genre.id })));

      // Insert seasons
      await LocalDB.insert(tvSeasonsInDB).values(tv.seasons.map((season) => ({ ...season, show_id: tv.id })));

      // Insert episodes
      for (const season of tv.seasons) {
        if (!season.episodes) return;

        await LocalDB.insert(tvEpisodesInDB).values(season.episodes.map((episode) => ({ ...episode, season_id: season.id })));
      }

      await LocalDB.update(tvEpisodesInDB).set({ watched_date: selectedDate }).where(eq(tvEpisodesInDB.id, currentEpisode.id));
    }
  };

  const renderItem = ({ item }: { item: (typeof seasonData.episodes)[0] }) => {
    const isChecked = "watched_date" in item ? item.watched_date !== null : false;

    return (
      <TvEpisodeItem
        episode_number={item.episode_number}
        name={item.name}
        vote_average={item.vote_average}
        isChecked={isChecked}
        onEpisodePress={() => {
          setCurrentEpisode(item);
          episodeDetailsRef.current?.present();
        }}
        onCheckboxPress={() => handleCheckboxPress(item, isChecked)}
      />
    );
  };

  return (
    <SafeAreaView>
      <WatchedDrawer drawerRef={watchedDrawerRef} releaseDate={currentEpisode?.air_date} onSubmit={handleUpsert} itemData={currentEpisode} />
      <EpisodeDetails
        episodeData={{ ...currentEpisode, show_id: showID, season_number: seasonNumber }}
        watchedDrawerRef={watchedDrawerRef}
        drawerRef={episodeDetailsRef}
      />

      <View style={styles.wrapper}>
        <Header seasonData={seasonData} />
        <View style={styles.listContainer}>
          <FlashList
            contentContainerStyle={{ paddingBottom: 200 }}
            data={seasonData.episodes}
            renderItem={renderItem}
            showsVerticalScrollIndicator={false}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 10,
  },
  listContainer: {
    height: "100%",
  },
  episodeNumber: {
    fontSize: 12,
  },
  episodeRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  episodeTitle: {
    fontWeight: "500",
    width: "80%",
    paddingTop: 2,
    paddingBottom: 5,
  },
  rightSection: {
    flexDirection: "row",
    alignItems: "center",
    width: "20%",
  },
  starIcon: {
    marginLeft: "auto",
  },
  voteAverage: {
    fontSize: 12,
  },
});
