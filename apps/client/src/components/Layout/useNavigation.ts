import { useSelector } from "react-redux";

import { useIsGuest } from "../../services/hooks/hooks";
import { selectAffinityEnabled } from "../../services/redux/modules/settings/selector";
import { navigation, NavigationLink } from "./navigation";

/** The navigation that the current user can use. */
export function useNavigation() {
  const isGuest = useIsGuest();
  const affinityEnabled = useSelector(selectAffinityEnabled);

  return navigation
    .map((group) => ({
      ...group,
      links: group.links.filter(
        (link) =>
          !(link.ownerOnly && isGuest) && !(link.affinity && !affinityEnabled),
      ),
    }))
    .filter((group) => group.links.length > 0);
}

/** "/top/songs" stays active on "/top/artists", because its section is "/top". */
export function isActiveLink(
  { to, section = to }: NavigationLink,
  pathname: string,
) {
  return (
    pathname === section || (to !== "/" && pathname.startsWith(`${section}/`))
  );
}
