import { PlaceOutlined } from "@mui/icons-material";
import { useState } from "react";

import { formatDistance } from "../../services/locale";
import {
  Button,
  ErrorState,
  Range,
  Section,
  SkeletonRows,
  Switch,
} from "../../ui";
import { CalendarSettings } from "./CalendarSettings";
import { PlaceDialog } from "./PlaceDialog";
import { RadarPage } from "./RadarPage";
import { useRadarSettings } from "./useRadarSettings";
import { WebhookSettings } from "./WebhookSettings";

import s from "./settings.module.css";

export function RadarSettings() {
  const { data, error, refetch, setData, change } = useRadarSettings();
  const [choosesPlace, setChoosesPlace] = useState(false);

  if (!data) {
    return (
      <RadarPage>
        {error ? (
          <ErrorState what="the settings" onRetry={refetch} />
        ) : (
          <SkeletonRows count={5} />
        )}
      </RadarPage>
    );
  }

  const { settings, calendarUrl } = data;
  const country = data.settings.place?.country;
  return (
    <RadarPage>
      <div className={s.settings}>
        <Section
          title={settings.place ? `Near ${settings.place.city}` : "Your city"}
          description={
            settings.place
              ? "Radar looks for concerts around this city."
              : "Choose a city, and Radar looks for concerts around it."
          }
          actions={
            <Button
              icon={<PlaceOutlined />}
              onClick={() => setChoosesPlace(true)}>
              {settings.place ? "Change city" : "Choose city"}
            </Button>
          }>
          <div className={s.stack}>
            <Range
              label="Distance to concerts"
              min={5}
              max={300}
              step={5}
              value={settings.radiusKm}
              display={formatDistance(settings.radiusKm, country)}
              onChange={(radiusKm) => change({ radiusKm })}
            />
            <Range
              label="Distance to festivals"
              min={0}
              max={2000}
              step={50}
              value={settings.festivalRadiusKm}
              display={
                settings.festivalRadiusKm === 0
                  ? "Same as concerts"
                  : formatDistance(settings.festivalRadiusKm, country)
              }
              onChange={(festivalRadiusKm) => change({ festivalRadiusKm })}
            />
          </div>
        </Section>
        <Section
          title="Reminders"
          description="They appear in your activity list, and on your phone if you set an address below.">
          <div className={s.stack}>
            <Switch
              label="New concert of one of your artists"
              checked={settings.announceConcerts}
              onChange={(announceConcerts) => change({ announceConcerts })}
            />
            <Switch
              label="Two weeks before a concert that you marked"
              checked={settings.remindTwoWeeksBefore}
              onChange={(remindTwoWeeksBefore) =>
                change({ remindTwoWeeksBefore })
              }
            />
            <Switch
              label="One day before a concert that you marked"
              checked={settings.remindDayBefore}
              onChange={(remindDayBefore) => change({ remindDayBefore })}
            />
            <Switch
              label="Also for “Interested”"
              description="Turn this off to get reminders only for “Going”."
              checked={settings.remindInterested}
              onChange={(remindInterested) => change({ remindInterested })}
            />
          </div>
        </Section>
        <CalendarSettings
          settings={settings}
          url={calendarUrl}
          onChange={change}
          onRenewed={(url) =>
            setData((page) => ({ ...page, calendarUrl: url }))
          }
        />
        <WebhookSettings
          url={settings.webhookUrl}
          onSaved={(webhookUrl) =>
            setData((page) => ({
              ...page,
              settings: { ...page.settings, webhookUrl },
            }))
          }
        />
      </div>
      {choosesPlace && (
        <PlaceDialog
          city={settings.place?.city}
          onClose={() => setChoosesPlace(false)}
          onChoose={(place) => {
            change({ place });
            setChoosesPlace(false);
          }}
        />
      )}
    </RadarPage>
  );
}
