import { AxiosError } from "axios";
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { recapApi } from "../../services/apis/recap";
import { EmptyState, ErrorState, LinkButton, Page, useQuery } from "../../ui";
import { World } from "./art/worlds";
import { prepareStory } from "./prepare";
import { Story } from "./story/Story";
import { TitleCard } from "./story/TitleCard";

/** The page of one story. The story itself covers the whole app. */
export default function RecapStory() {
  const { period = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Somebody who came from a link has no page of the app to go back to.
  const [cameFromLink] = useState(location.key === "default");
  const recap = useQuery(`recap-${period}`, () => recapApi.story(period));
  const [prepared, setPrepared] = useState<{
    period: string;
    worlds: World[];
  }>();

  const { data } = recap;
  useEffect(() => {
    let active = true;
    if (data) {
      void prepareStory(data).then((worlds) => {
        if (active) {
          setPrepared({ period: data.period, worlds });
        }
      });
    }
    return () => {
      active = false;
    };
  }, [data]);

  const close = () => {
    if (cameFromLink) {
      void navigate("/recap", { replace: true });
    } else {
      void navigate(-1);
    }
  };

  if (recap.error) {
    const { response } = recap.error as AxiosError;
    const isMissing = response?.status === 404 || response?.status === 400;
    return (
      <Page title="Recap">
        {isMissing ? (
          <EmptyState
            title="No recap for this time"
            action={<LinkButton to="/recap">See all recaps</LinkButton>}>
            There is not enough music in it to tell a story. A month needs about
            20 plays, a year about 30.
          </EmptyState>
        ) : (
          <ErrorState what="this recap" onRetry={recap.refetch} />
        )}
      </Page>
    );
  }
  if (!data || data.period !== period || prepared?.period !== period) {
    return <TitleCard period={period} onClose={close} />;
  }
  return (
    <Story key={period} recap={data} worlds={prepared.worlds} onClose={close} />
  );
}
