import { ReactNode } from "react";

import ImageTwoLines from "../../../components/ImageTwoLines";
import TitleCard from "../../../components/TitleCard";
import { DateFormatter } from "../../../services/date";
import { Album } from "../../../services/types";
import { Artwork } from "../../../ui";

import s from "./index.module.css";

interface FirstAndLastProps {
  firstAlbum: Album;
  lastAlbum: Album;
  firstDate: Date;
  lastDate: Date;
  firstElement: ReactNode;
  lastElement: ReactNode;
}

export default function FirstAndLast({
  firstDate,
  lastDate,
  firstAlbum,
  lastAlbum,
  firstElement,
  lastElement,
}: FirstAndLastProps) {
  return (
    <TitleCard title="First and last time listened">
      <div className={s.item}>
        <ImageTwoLines
          image={
            <Artwork
              images={lastAlbum.images}
              name={lastAlbum.name}
              size={48}
            />
          }
          first={lastElement}
          second={`Last listened on ${DateFormatter.listenedAt(new Date(lastDate))}`}
        />
      </div>
      <div className={s.item}>
        <ImageTwoLines
          image={
            <Artwork
              images={firstAlbum.images}
              name={firstAlbum.name}
              size={48}
            />
          }
          first={firstElement}
          second={`First listened on ${DateFormatter.listenedAt(new Date(firstDate))}`}
        />
      </div>
    </TitleCard>
  );
}
