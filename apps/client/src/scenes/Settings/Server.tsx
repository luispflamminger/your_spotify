import { useState } from "react";
import { useSelector } from "react-redux";

import { AdminAccount } from "../../services/redux/modules/admin/reducer";
import { selectAccounts } from "../../services/redux/modules/admin/selector";
import { deleteUser, setAdmin } from "../../services/redux/modules/admin/thunk";
import { selectSettings } from "../../services/redux/modules/settings/selector";
import {
  changeRegistrations,
  enableAffinity,
} from "../../services/redux/modules/settings/thunk";
import { useAppDispatch } from "../../services/redux/tools";
import { Button, Dialog, Section, Skeleton, Switch } from "../../ui";
import { SettingList, SettingRow } from "./SettingRow";

export function ServerSettings() {
  const dispatch = useAppDispatch();
  const settings = useSelector(selectSettings);
  const accounts = useSelector(selectAccounts);
  const [asked, setAsked] = useState<AdminAccount>();
  const [busy, setBusy] = useState(false);

  async function confirmDelete() {
    if (!asked) {
      return;
    }
    setBusy(true);
    await dispatch(deleteUser({ id: asked.id }));
    setBusy(false);
    setAsked(undefined);
  }

  return (
    <>
      <Section title="This server">
        {settings ? (
          <SettingList>
            <Switch
              label="New accounts"
              description="Everybody who can open this page can log in with Spotify and create an account"
              checked={settings.allowRegistrations}
              onChange={(value) => dispatch(changeRegistrations(value))}
            />
            <Switch
              label="Affinity"
              description="All accounts can compare their music with each other"
              checked={settings.allowAffinity}
              onChange={(value) => dispatch(enableAffinity(value))}
            />
          </SettingList>
        ) : (
          <Skeleton height={140} />
        )}
      </Section>
      <Section title="Accounts">
        <SettingList>
          {accounts.map((account) => (
            <SettingRow
              key={account.id}
              label={account.username}
              description={account.admin ? "Administrator" : undefined}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  dispatch(setAdmin({ id: account.id, status: !account.admin }))
                }>
                {account.admin
                  ? "Remove as administrator"
                  : "Make administrator"}
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => setAsked(account)}>
                Delete
              </Button>
            </SettingRow>
          ))}
        </SettingList>
      </Section>
      <Dialog
        open={asked !== undefined}
        onClose={() => setAsked(undefined)}
        title={`Delete the account of ${asked?.username}?`}
        description="This also deletes the whole listening history of the account. It cannot be undone."
        actions={
          <>
            <Button variant="ghost" onClick={() => setAsked(undefined)}>
              Cancel
            </Button>
            <Button variant="danger" busy={busy} onClick={confirmDelete}>
              Delete permanently
            </Button>
          </>
        }
      />
    </>
  );
}
