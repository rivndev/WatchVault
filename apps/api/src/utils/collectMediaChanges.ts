import { fetchTMDB } from "./fetchTMDB";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_WINDOW_DAYS = 14;
const RETENTION_DAYS = 90;
const INSERT_BATCH_SIZE = 100;
const MEDIA_TYPES = ["movie", "tv"] as const;

type MediaType = (typeof MEDIA_TYPES)[number];
type ChangeResult = { id: number };
type ChangesPage = {
  page: number;
  total_pages: number;
  results: ChangeResult[];
};

export const collectMediaChanges = async (env: CloudflareBindings, now = new Date()) => {
  const endDate = formatDate(startOfDay(now.getTime()) - DAY_MS);
  const outcomes = await Promise.allSettled(MEDIA_TYPES.map((mediaType) => collectMediaType(env, mediaType, endDate)));
  const failures = outcomes.filter((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");

  if (failures.length > 0) {
    throw new Error(
      `Failed to collect TMDB changes for ${failures.length} media type(s): ${failures.map((failure) => String(failure.reason)).join("; ")}`,
    );
  }
};

const collectMediaType = async (env: CloudflareBindings, mediaType: MediaType, endDate: string) => {
  const state = await env.TMDB_SYNC_DB.prepare("SELECT covered_through, retained_from FROM media_change_state WHERE media_type = ?")
    .bind(mediaType)
    .first<{ covered_through: number; retained_from: number }>();
  const firstDate = state ? formatDate(state.covered_through + 1) : addDays(endDate, -(MAX_WINDOW_DAYS - 1));
  let windowStart = firstDate;
  let retainedFrom = state?.retained_from ?? startOfDay(Date.parse(firstDate));

  while (windowStart <= endDate) {
    const windowEnd = minDate(endDate, addDays(windowStart, MAX_WINDOW_DAYS - 1));
    const ids = await fetchChangeWindow(env.TMDB_API_KEY, mediaType, windowStart, windowEnd);
    const coveredThrough = startOfDay(Date.parse(windowEnd)) + DAY_MS - 1;

    await insertChanges(env, mediaType, ids, coveredThrough);
    await env.TMDB_SYNC_DB.prepare(
      `INSERT INTO media_change_state (media_type, covered_through, retained_from)
       VALUES (?, ?, ?)
       ON CONFLICT(media_type) DO UPDATE SET covered_through = excluded.covered_through`,
    )
      .bind(mediaType, coveredThrough, retainedFrom)
      .run();

    windowStart = addDays(windowEnd, 1);
  }

  const retentionCutoff = startOfDay(Date.parse(endDate)) - (RETENTION_DAYS - 1) * DAY_MS;
  retainedFrom = Math.max(retainedFrom, retentionCutoff);
  await env.TMDB_SYNC_DB.batch([
    env.TMDB_SYNC_DB.prepare("DELETE FROM media_changes WHERE media_type = ? AND updated_at < ?").bind(mediaType, retainedFrom),
    env.TMDB_SYNC_DB.prepare("UPDATE media_change_state SET retained_from = ? WHERE media_type = ?").bind(retainedFrom, mediaType),
  ]);
};

const fetchChangeWindow = async (apiKey: string, mediaType: MediaType, startDate: string, endDate: string) => {
  const ids = new Set<number>();
  let totalPages: number | undefined;

  for (let page = 1; totalPages === undefined || page <= totalPages; page++) {
    const query = new URLSearchParams({ start_date: startDate, end_date: endDate, page: String(page) });
    const response = await fetchTMDB(`${mediaType}/changes?${query}`, apiKey);

    if (!response.ok) throw new Error(`TMDB ${mediaType} changes returned HTTP ${response.status}`);

    const body = (await response.json()) as ChangesPage;
    if (
      !Number.isInteger(body.page) ||
      body.page !== page ||
      !Number.isInteger(body.total_pages) ||
      body.total_pages < 1 ||
      !Array.isArray(body.results) ||
      body.results.some((result) => !Number.isInteger(result.id) || result.id <= 0)
    ) {
      throw new Error(`TMDB returned an invalid ${mediaType} changes page for ${startDate} through ${endDate}`);
    }

    if (totalPages !== undefined && body.total_pages !== totalPages) {
      throw new Error(`TMDB ${mediaType} changes page count changed during collection`);
    }

    totalPages = body.total_pages;
    for (const result of body.results) ids.add(result.id);
  }

  return [...ids];
};

const insertChanges = async (env: CloudflareBindings, mediaType: MediaType, ids: number[], updatedAt: number) => {
  for (let offset = 0; offset < ids.length; offset += INSERT_BATCH_SIZE) {
    const statements = ids
      .slice(offset, offset + INSERT_BATCH_SIZE)
      .map((id) =>
        env.TMDB_SYNC_DB.prepare("INSERT OR IGNORE INTO media_changes (media_type, tmdb_id, updated_at) VALUES (?, ?, ?)").bind(
          mediaType,
          id,
          updatedAt,
        ),
      );
    await env.TMDB_SYNC_DB.batch(statements);
  }
};

const startOfDay = (timestamp: number) => Math.floor(timestamp / DAY_MS) * DAY_MS;
const formatDate = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);
const addDays = (date: string, days: number) => formatDate(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS);
const minDate = (a: string, b: string) => (a < b ? a : b);
