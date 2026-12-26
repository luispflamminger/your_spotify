import { useEffect, useState } from "react";

import { Place, radarApi } from "../../services/apis/radar";
import { Dialog, ErrorState, TextField, useQuery } from "../../ui";

import s from "./settings.module.css";

const TYPING_DELAY_MS = 350;
const MIN_LENGTH = 2;

interface PlaceDialogProps {
  onClose: () => void;
  onChoose: (place: Place) => void;
}

export function PlaceDialog({ onClose, onChoose }: PlaceDialogProps) {
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), TYPING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const canSearch = search.length >= MIN_LENGTH;
  const { data, error, loading, refetch } = useQuery(
    canSearch ? `radar-cities-${search}` : null,
    () => radarApi.cities(search),
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Where do you go to concerts?"
      description="The search uses Open-Meteo, which gets only the text that you type.">
      <TextField
        label="City"
        type="search"
        placeholder="For example Hamburg"
        value={text}
        onChange={setText}
        autoFocus
      />
      {canSearch && error && <ErrorState what="the cities" onRetry={refetch} />}
      {canSearch && data && !error && (
        <ul className={s.cities} aria-busy={loading}>
          {data.map(({ region, ...place }) => (
            <li key={`${place.latitude},${place.longitude}`}>
              <button type="button" onClick={() => onChoose(place)}>
                <strong>{place.city}</strong>
                <span>{region}</span>
              </button>
            </li>
          ))}
          {data.length === 0 && <li>No city with this name.</li>}
        </ul>
      )}
    </Dialog>
  );
}
