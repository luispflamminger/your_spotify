import { Artwork } from "../../ui";

import s from "./Collage.module.css";

/** Up to four covers as one picture. */
export function Collage({ images, name }: { images: string[]; name: string }) {
  // Two or three covers would leave a hole.
  const shown = images.length >= 4 ? images.slice(0, 4) : images.slice(0, 1);
  if (shown.length < 4) {
    return <Artwork images={shown[0]} name={name} size="fill" />;
  }
  return (
    <span className={s.root}>
      {shown.map((image) => (
        <Artwork key={image} images={image} name={name} size="fill" />
      ))}
    </span>
  );
}
