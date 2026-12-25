import { ContentCopy, EventAvailableOutlined } from "@mui/icons-material";
import { useState } from "react";
import { CopyToClipboard } from "react-copy-to-clipboard";

import { radarApi, RadarSettings } from "../../services/apis/radar";
import { Button, Dialog, LinkButton, Section, Switch } from "../../ui";
import { useMessage } from "./useMessage";

import s from "./settings.module.css";

interface CalendarSettingsProps {
  settings: RadarSettings;
  url: string;
  onChange: (changes: Partial<RadarSettings>) => void;
  onRenewed: (url: string) => void;
}

export function CalendarSettings({
  settings,
  url,
  onChange,
  onRenewed,
}: CalendarSettingsProps) {
  const [asks, setAsks] = useState(false);
  const showMessage = useMessage();

  const renew = async () => {
    setAsks(false);
    try {
      const { data } = await radarApi.renewCalendar();
      onRenewed(data.calendarUrl);
      showMessage("success", "The old link does not work any more");
    } catch {
      showMessage("error", "Could not make a new link");
    }
  };

  return (
    <Section
      title="Calendar"
      description="Add this link to your calendar program to see the concerts that you marked. Everybody who has the link can read them.">
      <div className={s.stack}>
        <div className={s.link}>
          <code>{url}</code>
          <div className={s.buttons}>
            <CopyToClipboard
              text={url}
              onCopy={() => showMessage("success", "Calendar link copied")}>
              <Button icon={<ContentCopy />}>Copy link</Button>
            </CopyToClipboard>
            <LinkButton
              icon={<EventAvailableOutlined />}
              to={url.replace(/^https?:/, "webcal:")}>
              Open in calendar
            </LinkButton>
            <Button variant="ghost" onClick={() => setAsks(true)}>
              Make a new link
            </Button>
          </div>
        </div>
        <Switch
          label="All concerts of your artists"
          description="Also the concerts that you did not mark. They show as free time."
          checked={settings.calendarHasAll}
          onChange={(calendarHasAll) => onChange({ calendarHasAll })}
        />
      </div>
      <Dialog
        open={asks}
        onClose={() => setAsks(false)}
        title="Make a new calendar link?"
        description="Calendars that use the old link stop getting changes. You must add the new link there."
        actions={
          <>
            <Button onClick={() => setAsks(false)}>Keep the old link</Button>
            <Button variant="danger" onClick={renew}>
              Make a new link
            </Button>
          </>
        }
      />
    </Section>
  );
}
