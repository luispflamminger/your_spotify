import { useSelector } from "react-redux";

import { PageInterval } from "../../components/IntervalSelector/PageInterval";
import { selectRawIntervalDetail } from "../../services/redux/modules/user/selector";
import { Page } from "../../ui";
import { ArtistShares } from "./ArtistShares";
import { HoursOfDay } from "./HoursOfDay";
import { OverTime } from "./OverTime";
import { Collaborations, ReleaseYears } from "./Taste";

import s from "./index.module.css";

export default function AllStatistics() {
  const { interval } = useSelector(selectRawIntervalDetail);
  return (
    <Page
      title="Statistics"
      description="How your listening changes over time and through the day"
      actions={<PageInterval />}>
      <OverTime interval={interval} />
      <ArtistShares interval={interval} />
      <HoursOfDay interval={interval} />
      <div className={s.columns}>
        <ReleaseYears interval={interval} />
        <Collaborations interval={interval} />
      </div>
    </Page>
  );
}
