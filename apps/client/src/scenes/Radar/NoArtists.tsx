import { PersonSearchOutlined } from "@mui/icons-material";

import { StepProgress } from "../../components/JobProgress";
import { EmptyState } from "../../ui";

/** Radar has nobody to watch: not yet, or because there was little music. */
export function NoArtists({ choosing }: { choosing: boolean }) {
  return choosing ? (
    <EmptyState
      icon={<PersonSearchOutlined />}
      title="Finding out which artists matter to you"
      action={<StepProgress label="Comparing your plays and your library" />}>
      This takes a few seconds, and starts when your Spotify library has been
      read for the first time. The page then goes on by itself.
    </EmptyState>
  ) : (
    <EmptyState icon={<PersonSearchOutlined />} title="No artists to watch yet">
      Radar watches the artists that you follow in Spotify or play for about 90
      minutes, less if you also like their songs. It looks for them once a day.
    </EmptyState>
  );
}
