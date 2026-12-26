import { motion } from "motion/react";

import { formatPlural } from "../../../ui";
import { fitText } from "../story/fitText";
import { Cover, EASE, Rise, units, useStill, Words } from "../story/kit";
import { SlideDefinition } from "./definition";

import s from "./albums.module.css";
import l from "./layout.module.css";

export const albums: SlideDefinition<"albums"> = {
  seconds: 10,
  world: "butter",
  title: ({ albums: [first] }) =>
    `The album you lived in: ${first!.name}${first!.artist ? ` by ${first!.artist}` : ""}`,
  explain: ({ albums: list }) => ({
    text: "Albums that you played as albums. The score is the number of plays, reduced when most of them belong to a single song. One hit does not make an album.",
    rows: list.map((album): [string, string] => [
      album.name,
      `${formatPlural(album.plays, "play")}, ${album.songs} songs`,
    ]),
  }),
  View: function Albums({ slide }) {
    const still = useStill();
    const [first, ...others] = slide.albums;
    return (
      <div className={l.split}>
        <div className={l.head}>
          <Rise className={l.text}>The album you lived in</Rise>
          <Words
            as="h2"
            at={0.2}
            text={first!.name}
            fit={{ width: 88, height: 27, max: 14, min: 6 }}
          />
          <Rise at={0.7} className={l.text}>
            {first!.artist && (
              <>
                <strong>{first!.artist}</strong>.{" "}
              </>
            )}
            {formatPlural(first!.plays, "play")} over{" "}
            {formatPlural(first!.songs, "song")}, and most often{" "}
            {first!.favourite}.
          </Rise>
        </div>
        <div className={s.figure}>
          <div className={s.crate}>
            {/* The other records stand behind the first one. */}
            {[...others].reverse().map((album, index) => {
              const depth = others.length - index;
              return (
                <motion.div
                  key={album.id}
                  className={s.sleeve}
                  style={{ width: `${100 - depth * 7}%` }}
                  initial={still ? false : { y: "0%" }}
                  animate={{ y: `${-depth * 15}%` }}
                  transition={{
                    duration: 0.8,
                    delay: 0.5 + index * 0.16,
                    ease: EASE,
                  }}>
                  <Cover images={album.images} name={album.name} />
                </motion.div>
              );
            })}
            <motion.div
              className={s.disc}
              initial={still ? false : { x: "0%", rotate: -160 }}
              animate={{ x: "42%", rotate: 0 }}
              transition={{ duration: 1.5, delay: 1.5, ease: EASE }}>
              <Cover images={first!.images} name={first!.name} round />
            </motion.div>
            <div className={s.sleeve}>
              <Cover images={first!.images} name={first!.name} />
            </div>
          </div>
          <ol className={s.list} start={2}>
            {others.map((album, index) => (
              <li key={album.id}>
                <Rise at={2 + index * 0.12}>
                  <strong
                    style={{
                      fontSize: units(
                        fitText(album.name, {
                          width: 36,
                          height: 9,
                          max: 4.8,
                          min: 3.2,
                        }),
                      ),
                    }}>
                    {index + 2}. {album.name}
                  </strong>
                  <span>{album.artist}</span>
                </Rise>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  },
};
