import { LocalDB } from "@/src/db/DatabaseProvider";
import {
  mediaSyncStateInDB,
  moviesGenresInDB,
  moviesInDB,
  moviesToGenres,
  tvEpisodesInDB,
  tvGenresInDB,
  tvInDB,
  tvSeasonsInDB,
  tvToGenres,
} from "@/src/db/schema";
import { tmdbClient } from "@/src/utils/apiClient";
import { and, eq, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import { parseResponse } from "hono/client";

const ID_BATCH_SIZE = 500;

type MediaType = "movie" | "tv";
type SyncResult = { updated: number; unavailable: number };

let activeSync: Promise<SyncResult> | undefined;

export const syncCatalog = (locale: string) => {
  if (activeSync) return activeSync;

  activeSync = runCatalogSync(locale).finally(() => {
    activeSync = undefined;
  });
  return activeSync;
};

const runCatalogSync = async (locale: string): Promise<SyncResult> => {
  const outcomes = await Promise.allSettled([syncMedia("movie", locale), syncMedia("tv", locale)]);
  const failures = outcomes.filter((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");

  if (failures.length > 0) throw new Error(`Catalog sync failed: ${failures.map((failure) => errorMessage(failure.reason)).join("; ")}`);

  return outcomes.reduce(
    (total, outcome) => {
      if (outcome.status === "fulfilled") {
        total.updated += outcome.value.updated;
        total.unavailable += outcome.value.unavailable;
      }
      return total;
    },
    { updated: 0, unavailable: 0 },
  );
};

const syncMedia = async (mediaType: MediaType, locale: string): Promise<SyncResult> => {
  const ids =
    mediaType === "movie"
      ? (await LocalDB.select({ id: moviesInDB.id }).from(moviesInDB)).map(({ id }) => id)
      : (await LocalDB.select({ id: tvInDB.id }).from(tvInDB)).map(({ id }) => id);
  const savedState = await LocalDB.select({ checkpoint: mediaSyncStateInDB.checkpoint })
    .from(mediaSyncStateInDB)
    .where(eq(mediaSyncStateInDB.media_type, mediaType))
    .limit(1);
  const checkpoint = savedState[0]?.checkpoint ?? null;
  const chunks = checkpoint === null ? [[]] : chunk(ids, ID_BATCH_SIZE);
  if (chunks.length === 0) chunks.push([]);

  let through: number | null = null;
  let fullRefresh = false;
  const changedIds = new Set<number>();

  for (const idChunk of chunks) {
    const result = await requestChanges(mediaType, checkpoint, through, idChunk);
    if (through === null) through = result.checkpoint;
    if (result.checkpoint !== through) throw new Error(`Catalog sync checkpoint changed while reading ${mediaType} updates`);
    fullRefresh ||= result.fullRefresh;
    result.changedIds.forEach((id) => changedIds.add(id));
    if (fullRefresh) break;
  }

  const idsToRefresh = fullRefresh ? ids : ids.filter((id) => changedIds.has(id));
  let updated = 0;
  let unavailable = 0;

  for (const id of idsToRefresh) {
    const refreshed = mediaType === "movie" ? await refreshMovie(id, locale) : await refreshTv(id, locale);
    if (refreshed) updated += 1;
    else unavailable += 1;
  }

  if (through !== null) {
    await LocalDB.insert(mediaSyncStateInDB)
      .values({ media_type: mediaType, checkpoint: through })
      .onConflictDoUpdate({
        target: mediaSyncStateInDB.media_type,
        set: { checkpoint: through },
      });
  }

  return { updated, unavailable };
};

const requestChanges = async (mediaType: MediaType, checkpoint: number | null, through: number | null, ids: number[]) => {
  const emptyInput = { checkpoint: null, through: null, ids: [] };
  const input = { checkpoint, through, ids };
  const response = await parseResponse(
    tmdbClient.sync.$post({
      json: mediaType === "movie" ? { movies: input, tv: emptyInput } : { movies: emptyInput, tv: input },
    }),
  );

  return mediaType === "movie" ? response.movies : response.tv;
};

const refreshMovie = async (id: number, locale: string) => {
  const response = await tmdbClient.movie[":id"].$get({
    param: { id: String(id) },
    query: { language: locale, region: "US" },
  });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`Movie ${id} refresh returned HTTP ${response.status}`);
  const movie = await parseResponse(response);

  await LocalDB.transaction(async (tx) => {
    await tx
      .insert(moviesInDB)
      .values({
        id: movie.id,
        title: movie.title,
        overview: movie.overview,
        release_date: movie.release_date,
        runtime: movie.runtime,
        backdrop_path: movie.backdrop_path,
        poster_path: movie.poster_path,
      })
      .onConflictDoUpdate({
        target: moviesInDB.id,
        set: {
          title: movie.title,
          overview: movie.overview,
          release_date: movie.release_date,
          runtime: movie.runtime,
          backdrop_path: movie.backdrop_path,
          poster_path: movie.poster_path,
        },
      });

    if (movie.genres.length > 0) {
      await tx
        .insert(moviesGenresInDB)
        .values(movie.genres)
        .onConflictDoUpdate({ target: moviesGenresInDB.id, set: { name: sql`excluded.name` } });
    }

    await tx.delete(moviesToGenres).where(eq(moviesToGenres.movie_id, id));
    if (movie.genres.length > 0) {
      await tx.insert(moviesToGenres).values(movie.genres.map(({ id: genreId }) => ({ movie_id: id, genre_id: genreId })));
    }
  });

  return true;
};

const refreshTv = async (id: number, locale: string) => {
  const response = await tmdbClient.tv[":id"]["to-local-db"].$get({
    param: { id: String(id) },
    query: { language: locale },
  });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`TV show ${id} refresh returned HTTP ${response.status}`);
  const show = await parseResponse(response);

  await LocalDB.transaction(async (tx) => {
    await tx
      .insert(tvInDB)
      .values({
        id: show.id,
        name: show.name,
        overview: show.overview,
        first_air_date: show.first_air_date,
        backdrop_path: show.backdrop_path,
        poster_path: show.poster_path,
      })
      .onConflictDoUpdate({
        target: tvInDB.id,
        set: {
          name: show.name,
          overview: show.overview,
          first_air_date: show.first_air_date,
          backdrop_path: show.backdrop_path,
          poster_path: show.poster_path,
        },
      });

    if (show.genres.length > 0) {
      await tx
        .insert(tvGenresInDB)
        .values(show.genres)
        .onConflictDoUpdate({ target: tvGenresInDB.id, set: { name: sql`excluded.name` } });
    }

    await tx.delete(tvToGenres).where(eq(tvToGenres.show_id, id));
    if (show.genres.length > 0) {
      await tx.insert(tvToGenres).values(show.genres.map(({ id: genreId }) => ({ show_id: id, genre_id: genreId })));
    }

    const existingSeasons = await tx.select({ id: tvSeasonsInDB.id }).from(tvSeasonsInDB).where(eq(tvSeasonsInDB.show_id, id));
    const incomingSeasonIds = new Set(show.seasons.map((season) => season.id));

    for (const season of show.seasons) {
      await tx
        .insert(tvSeasonsInDB)
        .values({
          id: season.id,
          name: season.name,
          season_number: season.season_number,
          overview: season.overview,
          poster_path: season.poster_path,
          show_id: id,
        })
        .onConflictDoUpdate({
          target: tvSeasonsInDB.id,
          set: {
            name: season.name,
            season_number: season.season_number,
            overview: season.overview,
            poster_path: season.poster_path,
            show_id: id,
          },
        });

      const currentEpisodeIds = season.episodes.map((episode) => episode.id);
      for (const episode of season.episodes) {
        await tx
          .insert(tvEpisodesInDB)
          .values({ ...episode, season_id: season.id })
          .onConflictDoUpdate({
            target: tvEpisodesInDB.id,
            set: {
              name: episode.name,
              episode_number: episode.episode_number,
              overview: episode.overview,
              runtime: episode.runtime,
              air_date: episode.air_date,
              vote_average: episode.vote_average,
              vote_count: episode.vote_count,
              season_id: season.id,
            },
          });
      }

      if (currentEpisodeIds.length > 0) {
        await tx
          .delete(tvEpisodesInDB)
          .where(and(eq(tvEpisodesInDB.season_id, season.id), isNull(tvEpisodesInDB.watched_date), notInArray(tvEpisodesInDB.id, currentEpisodeIds)));
      } else {
        await tx.delete(tvEpisodesInDB).where(and(eq(tvEpisodesInDB.season_id, season.id), isNull(tvEpisodesInDB.watched_date)));
      }
    }

    for (const season of existingSeasons) {
      if (incomingSeasonIds.has(season.id)) continue;
      const watchedEpisodes = await tx
        .select({ id: tvEpisodesInDB.id })
        .from(tvEpisodesInDB)
        .where(and(eq(tvEpisodesInDB.season_id, season.id), isNotNull(tvEpisodesInDB.watched_date)))
        .limit(1);
      if (watchedEpisodes.length === 0) {
        await tx.delete(tvSeasonsInDB).where(eq(tvSeasonsInDB.id, season.id));
      }
    }
  });

  return true;
};

const chunk = (items: number[], size: number) => {
  const chunks: number[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
};

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
