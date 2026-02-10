import { LocalDB } from "@/src/db/DatabaseProvider";
import { tvEpisodesInDB, tvInDB, tvSeasonsInDB, tvToGenres } from "@/src/db/schema";
import { tmdbClient } from "@/src/utils/apiClient";
import { and, eq, isNotNull } from "drizzle-orm";
import { parseResponse } from "hono/client";

export type TvEpisode =
  | NonNullable<Awaited<ReturnType<typeof seasonDataQuery>>>["episodes"][0]
  | NonNullable<Awaited<ReturnType<typeof apiSeasonDataQuery>>>["episodes"][0];

export const seasonDataQuery = (id: number) =>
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
  });

export const apiSeasonDataQuery = (showId: string, seasonNumber: string, locale: string) =>
  parseResponse(
    tmdbClient.tv[":id"].season[":seasonNumber"].$get({
      param: {
        id: showId,
        seasonNumber: seasonNumber,
      },
      query: {
        language: locale,
      },
    }),
  );

export const upsertTvShow = async (selectedDate: string, tvShow: { id: number; isInDB: boolean; episodeId: number }, locale: string) => {
  if (!tvShow) return;

  // In DB - just update
  if (tvShow.isInDB) {
    await LocalDB.update(tvEpisodesInDB).set({ watched_date: selectedDate }).where(eq(tvEpisodesInDB.id, tvShow.episodeId));
  } else {
    // Add show to db
    // Add TV Series
    const tv = await parseResponse(
      tmdbClient.tv[":id"]["to-local-db"].$get({
        param: {
          id: tvShow.id.toString(),
        },
        query: {
          language: locale,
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

    await LocalDB.update(tvEpisodesInDB).set({ watched_date: selectedDate }).where(eq(tvEpisodesInDB.id, tvShow.episodeId));
  }
};
