CREATE TABLE `media_sync_state` (
  `media_type` text PRIMARY KEY NOT NULL,
  `checkpoint` integer
);
