import { useSelector } from "react-redux";

import { selectAffinityEnabled } from "../../services/redux/modules/settings/selector";
import {
  selectIsPublic,
  selectUser,
} from "../../services/redux/modules/user/selector";
import { navigation } from "./navigation";

/** The navigation that the current user can use. */
export function useNavigation() {
  const user = useSelector(selectUser);
  const isPublic = useSelector(selectIsPublic);
  const affinityEnabled = useSelector(selectAffinityEnabled);
  const isGuest = isPublic || user?.isGuest;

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

/** "/settings/account" also marks "/settings/statistics" as active. */
export function isActiveLink(to: string, pathname: string) {
  if (to === "/") {
    return pathname === "/";
  }
  const section = to.startsWith("/settings") ? "/settings" : to;
  return pathname === section || pathname.startsWith(`${section}/`);
}
