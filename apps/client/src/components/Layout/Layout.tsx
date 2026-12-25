import { Menu, Search } from "@mui/icons-material";
import clsx from "clsx";
import { ReactNode, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useLocation, useNavigationType } from "react-router-dom";

import {
  selectPublicToken,
  selectUser,
} from "../../services/redux/modules/user/selector";
import { useRegisterShortcut } from "../../services/shortcuts";
import { Dialog } from "../../ui";
import { CommandPalette } from "../CommandPalette/CommandPalette";
import { ConnectionBanner } from "../ReconnectBanner";
import { Logo } from "./Logo";
import { NavLinks } from "./NavLinks";
import { SiderFooter } from "./SiderFooter";
import { isActiveLink, useNavigation } from "./useNavigation";

import s from "./index.module.css";

export default function Layout({ children }: { children: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const user = useSelector(selectUser);
  const publicToken = useSelector(selectPublicToken);
  const tabs = useNavigation()
    .flatMap((group) => group.links)
    .filter((link) => link.tab);

  useRegisterShortcut("Meta+k", () => setPaletteOpen(true));

  useEffect(() => {
    setMenuOpen(false);
    // The browser itself restores the position when the user goes back.
    if (navigationType !== "POP") {
      window.scrollTo(0, 0);
    }
  }, [pathname, navigationType]);

  // The sign-in page and the first load have no navigation.
  if (!user) {
    return <main>{children}</main>;
  }

  return (
    <div className={s.root}>
      <a className={s.skip} href="#content">
        Skip to content
      </a>
      <aside className={s.sider}>
        <Logo />
        <button
          type="button"
          className={s.search}
          onClick={() => setPaletteOpen(true)}>
          <Search />
          <span>Search</span>
          <kbd>{navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl"} K</kbd>
        </button>
        <NavLinks />
        <SiderFooter />
      </aside>

      <main id="content" className={s.content}>
        {publicToken && <p className={s.guest}>You see this page as a guest</p>}
        <ConnectionBanner />
        {children}
      </main>

      <nav className={s.tabbar} aria-label="Main">
        {tabs.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            aria-current={isActiveLink(link, pathname) ? "page" : undefined}
            className={clsx({ [s.activetab!]: isActiveLink(link, pathname) })}>
            {link.icon}
            {link.label}
          </Link>
        ))}
        <button type="button" onClick={() => setPaletteOpen(true)}>
          <Search />
          Search
        </button>
        <button type="button" onClick={() => setMenuOpen(true)}>
          <Menu />
          More
        </button>
      </nav>

      <Dialog title="Menu" open={menuOpen} onClose={() => setMenuOpen(false)}>
        <NavLinks />
        <SiderFooter />
      </Dialog>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
