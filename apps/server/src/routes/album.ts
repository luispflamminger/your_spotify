import { Router } from "express";
import { z } from "zod";

import {
  getArtists,
  getListeningOf,
  getMostListenedOf,
  getRankOf,
  ItemType,
} from "../database";
import { getAlbums } from "../database/queries/album";
import { isLoggedOrGuest, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";

export const router = Router();

const getAlbumsSchema = z.object({ ids: z.string() });

router.get("/:ids", isLoggedOrGuest, async (req, res) => {
  const { ids } = validate(req.params, getAlbumsSchema);
  const albums = await getAlbums(ids.split(","));
  if (!albums || albums.length === 0) {
    res.status(404).end();
    return;
  }
  res.status(200).send(albums);
});

// Some box sets have hundreds of songs.
const MAX_ALBUM_SONGS = 100;

const getAlbumStats = z.object({ id: z.string() });

router.get("/:id/stats", isLoggedOrGuest, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { id } = validate(req.params, getAlbumStats);
  const [album] = await getAlbums([id]);
  if (!album) {
    res.status(404).end();
    return;
  }
  const [listening, tracks, artists] = await Promise.all([
    getListeningOf(ItemType.album, user, id),
    getMostListenedOf(ItemType.album, user, id, "track", MAX_ALBUM_SONGS),
    getArtists(album.artists),
  ]);
  if (!listening) {
    res.status(200).send({ code: "NEVER_LISTENED" });
    return;
  }
  res.status(200).send({ album, artists, ...listening, tracks });
});

router.get("/:id/rank", isLoggedOrGuest, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { id } = validate(req.params, getAlbumStats);
  const [album] = await getAlbums([id]);
  if (!album) {
    res.status(404).end();
    return;
  }
  const rank = await getRankOf(ItemType.album, user, id);
  if (!rank) {
    res.status(404).end();
    return;
  }
  res.status(200).send(rank);
});
