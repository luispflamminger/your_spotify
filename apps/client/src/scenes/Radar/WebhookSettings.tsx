import { isAxiosError } from "axios";
import { useState } from "react";

import { radarApi } from "../../services/apis/radar";
import { Button, Section, TextField } from "../../ui";
import { useMessage } from "./useMessage";

import s from "./settings.module.css";

interface WebhookSettingsProps {
  url: string;
  /** Called after the server accepted the address. */
  onSaved: (webhookUrl: string) => void;
}

const explain = (error: unknown) =>
  (isAxiosError<{ reason?: string }>(error) && error.response?.data?.reason) ||
  "The address did not work";

export function WebhookSettings({ url, onSaved }: WebhookSettingsProps) {
  const [text, setText] = useState(url);
  const [busy, setBusy] = useState(false);
  const showMessage = useMessage();
  const address = text.trim();

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      showMessage("success", done);
    } catch (error) {
      showMessage("error", explain(error));
    }
    setBusy(false);
  };

  const save = () =>
    run(
      async () => {
        await radarApi.changeSettings({ webhookUrl: address });
        onSaved(address);
      },
      address ? "Address saved" : "Messages are off",
    );

  return (
    <Section
      title="Messages to your phone"
      description="Radar can send new concerts and reminders to an address, for example a topic of ntfy. Each message is a POST request with a title and a text. An empty field turns this off.">
      <form
        className={s.webhook}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}>
        <TextField
          label="Address"
          type="url"
          placeholder="https://ntfy.example.org/my-topic"
          value={text}
          onChange={setText}
        />
        <Button type="submit" disabled={busy || address === url}>
          Save
        </Button>
        <Button
          variant="ghost"
          disabled={busy || !address}
          onClick={() =>
            run(() => radarApi.testWebhook(address), "Test message sent")
          }>
          Send test
        </Button>
      </form>
    </Section>
  );
}
