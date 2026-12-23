import * as v from "valibot";

export const SyncQuery = v.object({
  movies: v.object({
    checkpoint: v.nullable(v.number()),
    through: v.nullable(v.number()),
    ids: v.pipe(v.array(v.number()), v.maxLength(500)),
  }),
  tv: v.object({
    checkpoint: v.nullable(v.number()),
    through: v.nullable(v.number()),
    ids: v.pipe(v.array(v.number()), v.maxLength(500)),
  }),
});
