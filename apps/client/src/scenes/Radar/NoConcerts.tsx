import {
  EventOutlined,
  PlaceOutlined,
  VpnKeyOutlined,
} from "@mui/icons-material";
import { useState } from "react";

import { StepProgress } from "../../components/JobProgress";
import { ConcertsPage, Place, radarApi } from "../../services/apis/radar";
import { Button, EmptyState, LinkButton, usePolling } from "../../ui";
import { NoArtists } from "./NoArtists";
import { PlaceDialog } from "./PlaceDialog";
import { useMessage } from "./useMessage";

const POLL_MS = 4000;

function ChoosePlace({ onChosen }: { onChosen: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const showMessage = useMessage();
  const choose = async (place: Place) => {
    setIsOpen(false);
    try {
      await radarApi.changeSettings({ place });
      onChosen();
    } catch {
      showMessage("error", "Could not save your city");
    }
  };
  return (
    <>
      <EmptyState
        icon={<PlaceOutlined />}
        title="Where do you go to concerts?"
        action={
          <Button variant="primary" onClick={() => setIsOpen(true)}>
            Choose your city
          </Button>
        }>
        Radar then looks for concerts of the artists that you play most.
      </EmptyState>
      {isOpen && (
        <PlaceDialog onClose={() => setIsOpen(false)} onChoose={choose} />
      )}
    </>
  );
}

interface NoConcertsProps {
  page: ConcertsPage;
  refetch: () => void;
}

/** Says why there are no concerts, and what to do about it. */
export function NoConcerts({ page, refetch }: NoConcertsProps) {
  const { source, place, choosingArtists } = page;
  const searching =
    !source.checkedAt && !source.failingSince && !source.limitReached;
  usePolling(
    source.enabled && place !== undefined && (choosingArtists || searching),
    refetch,
    POLL_MS,
  );
  if (!source.enabled) {
    return (
      <EmptyState
        icon={<VpnKeyOutlined />}
        title="Concerts need a free key"
        action={<LinkButton to="/radar/releases">See new releases</LinkButton>}>
        They come from JamBase. Whoever runs this server can create a key at{" "}
        <a href="https://data.jambase.com" target="_blank" rel="noreferrer">
          data.jambase.com
        </a>{" "}
        and set it as JAMBASE_API_KEY.
      </EmptyState>
    );
  }
  if (!place) {
    return <ChoosePlace onChosen={refetch} />;
  }
  if (choosingArtists) {
    return <NoArtists choosing />;
  }
  if (searching) {
    return (
      <EmptyState
        icon={<EventOutlined />}
        title={`Looking for concerts near ${place.city}`}
        action={
          <StepProgress label="Searching" detail="usually less than a minute" />
        }>
        Concerts appear here by themselves. Later, Radar looks once a day.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={<EventOutlined />}
      title={`No concerts found near ${place.city}`}
      action={
        <LinkButton to="/radar/settings">Change place or distance</LinkButton>
      }>
      Radar looks once a day for the artists that you play most, up to 6 months
      ahead.
    </EmptyState>
  );
}
