import { sValidator } from "@hono/standard-validator";
import { Hono } from "hono";
import { SyncQuery } from "./schema";

const app = new Hono<{ Bindings: CloudflareBindings }>();

const routes = app.post("/", sValidator("json", SyncQuery), async (c) => {
  const { movies, tv } = c.req.valid("json");

  try {
    const [movieChanges, tvChanges] = await Promise.all([
      getChanges(c.env.TMDB_SYNC_DB, "movie", movies),
      getChanges(c.env.TMDB_SYNC_DB, "tv", tv),
    ]);

    return c.json({ movies: movieChanges, tv: tvChanges });
  } catch (e) {
    console.error("Failed to query catalog changes", e);
    return c.json({ error: "Failed to query catalog changes" }, 500);
  }
});

type MediaType = "movie" | "tv";
type MediaSyncInput = { checkpoint: number | null; through: number | null; ids: number[] };

const getChanges = async (database: D1Database, mediaType: MediaType, input: MediaSyncInput) => {
  const state = await database
    .prepare("SELECT covered_through, retained_from FROM media_change_state WHERE media_type = ?")
    .bind(mediaType)
    .first<{ covered_through: number; retained_from: number }>();

  if (!state) return { changedIds: [], checkpoint: null, fullRefresh: true };

  const fullRefresh = input.checkpoint === null || input.checkpoint < state.retained_from - 1;
  const checkpoint = Math.min(input.through ?? state.covered_through, state.covered_through);
  let changedIds: number[] = [];

  if (!fullRefresh && input.ids.length > 0) {
    const placeholders = input.ids.map(() => "?").join(",");
    const { results } = await database
      .prepare(
        `SELECT DISTINCT tmdb_id FROM media_changes WHERE media_type = ? AND updated_at > ? AND updated_at <= ? AND tmdb_id IN (${placeholders})`,
      )
      .bind(mediaType, input.checkpoint, checkpoint, ...input.ids)
      .all<{ tmdb_id: number }>();
    changedIds = results.map(({ tmdb_id }) => tmdb_id);
  }

  return { changedIds, checkpoint, fullRefresh };
};

export default routes;
