import { ReactNode } from "react";

import { Page, TabLinks } from "../../ui";

interface RadarPageProps {
  description?: ReactNode;
  actions?: ReactNode;
  artwork?: string;
  children: ReactNode;
}

/** Title and tabs that all pages of Radar share. */
export function RadarPage(props: RadarPageProps) {
  return (
    <Page
      title="Radar"
      toolbar={
        <TabLinks
          label="Radar"
          tabs={[
            { to: "/radar", label: "Concerts", end: true },
            { to: "/radar/releases", label: "Releases" },
            { to: "/radar/artists", label: "Artists" },
            { to: "/radar/settings", label: "Settings" },
          ]}
        />
      }
      {...props}
    />
  );
}
