import { useSelector } from "react-redux";
import { Navigate, useParams } from "react-router-dom";

import { useIsGuest } from "../../services/hooks/hooks";
import { selectUser } from "../../services/redux/modules/user/selector";
import { Page, TabLinks } from "../../ui";
import { AccountSettings, Appearance } from "./Account";
import { ImportSettings } from "./Import";
import { ServerSettings } from "./Server";
import { StatisticsSettings } from "./Statistics";

const TABS = [
  { id: "account", label: "Account", content: <AccountSettings /> },
  { id: "statistics", label: "Statistics", content: <StatisticsSettings /> },
  { id: "import", label: "Import", content: <ImportSettings /> },
  {
    id: "admin",
    label: "Server",
    content: <ServerSettings />,
    adminOnly: true,
  },
];

export default function Settings() {
  const { tab } = useParams();
  const user = useSelector(selectUser);
  const isGuest = useIsGuest();

  if (isGuest) {
    return (
      <Page title="Settings">
        <Appearance />
      </Page>
    );
  }

  const tabs = TABS.filter((entry) => !entry.adminOnly || user?.admin);
  const current = tabs.find((entry) => entry.id === tab);
  if (!current) {
    return <Navigate to="/settings/account" replace />;
  }
  return (
    <Page
      title="Settings"
      toolbar={
        <TabLinks
          label="Settings"
          tabs={tabs.map(({ id, label }) => ({ to: `/settings/${id}`, label }))}
        />
      }>
      {current.content}
    </Page>
  );
}
