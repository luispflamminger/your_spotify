import clsx from "clsx";
import { Link, useLocation } from "react-router-dom";

import { isActiveLink, useNavigation } from "./useNavigation";

import s from "./index.module.css";

export function NavLinks() {
  const { pathname } = useLocation();
  const groups = useNavigation();
  return (
    <nav className={s.nav}>
      {groups.map((group, index) => (
        <div key={group.label ?? index}>
          {group.label && <span className={s.grouplabel}>{group.label}</span>}
          {group.links.map((link) => {
            const active = isActiveLink(link.to, pathname);
            return (
              <Link
                key={link.to}
                to={link.to}
                aria-current={active ? "page" : undefined}
                className={clsx(s.link, { [s.active!]: active })}>
                {link.icon}
                {link.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
