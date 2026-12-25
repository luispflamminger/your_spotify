import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test } from "vitest";

import store from "../../services/redux";
import { getSettings } from "../../services/redux/modules/settings/thunk";
import { setPublicToken } from "../../services/redux/modules/user/reducer";
import { GlobalPreferences } from "../../services/types";
import { NavLinks } from "./NavLinks";

afterEach(() => {
  store.dispatch(setPublicToken(null));
});

function renderAt(path: string, allowAffinity = true) {
  store.dispatch(
    getSettings.fulfilled({ allowAffinity } as GlobalPreferences, "test"),
  );
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <NavLinks />
      </MemoryRouter>
    </Provider>,
  );
}

test("marks the page, also when its address is another tab of it", () => {
  renderAt("/top/artists");

  expect(screen.getByRole("link", { current: "page" }).textContent).toBe(
    "Charts",
  );
});

test("hides the pages of the owner from guests", () => {
  store.dispatch(setPublicToken("invented-token"));
  renderAt("/");

  expect(screen.getByRole("link", { name: "History" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Affinity" })).toBeNull();
});

test("hides affinity when the server does not allow it", () => {
  renderAt("/", false);

  expect(screen.queryByRole("link", { name: "Affinity" })).toBeNull();
});
