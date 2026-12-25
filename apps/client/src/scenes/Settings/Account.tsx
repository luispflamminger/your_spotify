import { ContentCopy } from "@mui/icons-material";
import { FormEvent, useState } from "react";
import { CopyToClipboard } from "react-copy-to-clipboard";
import { useSelector } from "react-redux";

import { describeEnd } from "../../components/ReconnectBanner";
import { api } from "../../services/apis/api";
import { alertMessage } from "../../services/redux/modules/message/reducer";
import {
  selectConnection,
  selectDarkMode,
  selectUser,
} from "../../services/redux/modules/user/selector";
import {
  changeUsername,
  deletePublicToken,
  generateNewPublicToken,
  setDarkMode,
} from "../../services/redux/modules/user/thunk";
import { useAppDispatch } from "../../services/redux/tools";
import { getSpotifyLogUrl } from "../../services/tools";
import {
  AnchorButton,
  Button,
  Dialog,
  Section,
  Segmented,
  TextField,
  useQuery,
} from "../../ui";
import { SettingList, SettingRow } from "./SettingRow";

import s from "./index.module.css";

export function AccountSettings() {
  return (
    <>
      <Profile />
      <Appearance />
      <SpotifyAccount />
      <PublicLink />
    </>
  );
}

function Profile() {
  const dispatch = useAppDispatch();
  const user = useSelector(selectUser);
  const [name, setName] = useState(user?.username ?? "");
  const [busy, setBusy] = useState(false);

  async function rename(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    await dispatch(changeUsername(name.trim()));
    setBusy(false);
  }

  return (
    <Section title="Your account">
      <SettingList>
        <form className={s.form} onSubmit={rename}>
          <TextField label="Name" value={name} onChange={setName} />
          <Button
            type="submit"
            busy={busy}
            disabled={name.trim() === "" || name.trim() === user?.username}>
            Rename
          </Button>
        </form>
        <SettingRow label="Account ID">
          <code>{user?._id}</code>
        </SettingRow>
      </SettingList>
    </Section>
  );
}

export function Appearance() {
  const dispatch = useAppDispatch();
  const mode = useSelector(selectDarkMode);
  return (
    <Section title="Appearance">
      <SettingList>
        <SettingRow label="Colours">
          <Segmented
            label="Colours"
            value={mode}
            onChange={(value) => dispatch(setDarkMode(value))}
            options={[
              { value: "follow", label: "Like the system" },
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
            ]}
          />
        </SettingRow>
      </SettingList>
    </Section>
  );
}

function SpotifyAccount() {
  const { data, error } = useQuery("spotify-account", api.sme);
  const connection = useSelector(selectConnection);
  return (
    <Section title="Spotify account">
      <SettingList>
        {data && (
          <>
            <SettingRow label="Spotify ID">{data.id}</SettingRow>
            <SettingRow label="Mail">{data.email}</SettingRow>
            <SettingRow label="Subscription">{data.product}</SettingRow>
          </>
        )}
        <SettingRow
          label="Connection"
          description={
            connection?.state === "lost"
              ? "It has ended. New plays are not recorded until you connect again."
              : [
                  ...(error ? ["Spotify did not answer now."] : []),
                  ...(connection ? [describeEnd(connection)] : []),
                  "Connect again also when new plays are missing, or when the app asks for more permissions.",
                ].join(" ")
          }>
          <AnchorButton href={getSpotifyLogUrl()}>Connect again</AnchorButton>
        </SettingRow>
      </SettingList>
    </Section>
  );
}

function PublicLink() {
  const dispatch = useAppDispatch();
  const user = useSelector(selectUser);
  const [asked, setAsked] = useState<"replace" | "delete">();
  const link = `${window.location.origin}/?token=${user?.publicToken}`;

  function confirm() {
    dispatch(
      asked === "delete" ? deletePublicToken() : generateNewPublicToken(),
    );
    setAsked(undefined);
  }

  return (
    <Section
      title="Public link"
      description="Everybody with the link can see your statistics, but not change anything. The share button in the menu copies a link to the current page.">
      {user?.publicToken ? (
        <SettingList>
          <SettingRow
            label="Your link"
            description={<span className={s.link}>{link}</span>}>
            <CopyToClipboard
              text={link}
              onCopy={() =>
                dispatch(
                  alertMessage({
                    level: "success",
                    message: "Copied the link",
                  }),
                )
              }>
              <Button icon={<ContentCopy />}>Copy</Button>
            </CopyToClipboard>
            <Button variant="ghost" onClick={() => setAsked("replace")}>
              Replace
            </Button>
            <Button variant="danger" onClick={() => setAsked("delete")}>
              Delete
            </Button>
          </SettingRow>
        </SettingList>
      ) : (
        <Button onClick={() => dispatch(generateNewPublicToken())}>
          Create a public link
        </Button>
      )}
      <Dialog
        open={asked !== undefined}
        onClose={() => setAsked(undefined)}
        title={asked === "delete" ? "Delete the link?" : "Replace the link?"}
        description="The old link stops working at once, for everybody who has it."
        actions={
          <>
            <Button variant="ghost" onClick={() => setAsked(undefined)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirm}>
              {asked === "delete" ? "Delete link" : "Replace link"}
            </Button>
          </>
        }
      />
    </Section>
  );
}
