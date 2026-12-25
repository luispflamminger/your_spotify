import { Recap, RecapSlide } from "../../services/apis/recap";
import { colorsOf } from "./art/CoverArt";
import { World, worldFrom, WORLDS } from "./art/worlds";
import { definitionOf } from "./slides/registry";
import { largest } from "./story/kit";

/** A slow picture must not hold up the story. */
const MAX_WAIT_MS = 2500;

async function worldOf(slide: RecapSlide): Promise<World> {
  const { artwork, world } = definitionOf(slide);
  const colors = artwork ? await colorsOf(artwork.images(slide)) : [];
  return colors.length > 0 ? worldFrom(colors, artwork!.mood) : WORLDS[world];
}

const withLimit = <T>(work: Promise<T>, fallback: T) =>
  Promise.race([
    work.catch(() => fallback),
    new Promise<T>((resolve) => {
      window.setTimeout(() => resolve(fallback), MAX_WAIT_MS);
    }),
  ]);

/** The colours of all slides, so that they do not change on the screen. */
export async function prepareStory({ slides }: Recap) {
  const [first] = slides;
  const images = first && definitionOf(first).artwork?.images(first);
  const url = images && largest(images);
  const [worlds] = await Promise.all([
    Promise.all(
      slides.map((slide) =>
        withLimit(worldOf(slide), WORLDS[definitionOf(slide).world]),
      ),
    ),
    url ? withLimit(preload(url), undefined) : undefined,
  ]);
  return worlds;
}

async function preload(url: string) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
}
