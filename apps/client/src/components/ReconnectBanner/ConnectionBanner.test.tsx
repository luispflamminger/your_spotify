import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, expect, test } from "vitest";

import { ConnectionBanner, ReconnectBanner } from ".";
import store from "../../services/redux";
import { checkLogged } from "../../services/redux/modules/user/thunk";
import {
  SpotifyConnection,
  User,
} from "../../services/redux/modules/user/types";

const signIn = (connection?: SpotifyConnection) =>
  act(() =>
    store.dispatch(checkLogged.fulfilled({ connection } as User, "test")),
  );

afterEach(() => {
  act(() => store.dispatch(checkLogged.fulfilled(null, "test")));
});

const renderBanners = () =>
  render(
    <Provider store={store}>
      <ConnectionBanner />
      <ReconnectBanner>New permissions are needed.</ReconnectBanner>
    </Provider>,
  );

test.each<[string, SpotifyConnection | undefined]>([
  ["the connection works", { state: "ok", latest: false }],
  ["the user is a guest", undefined],
])("says nothing while %s", (_, connection) => {
  signIn(connection);
  renderBanners();
  expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
    "Reconnect Spotify",
  ]);
});

test("says when the connection ends, and if the date is not sure", () => {
  const expiresAt = "2027-06-25T12:00:00Z";
  signIn({ state: "expiring", expiresAt, latest: false });
  renderBanners();
  expect(screen.getByText(/It ends on June 25, 2027, because/)).toBeTruthy();
  expect(
    screen.getAllByRole("button", { name: "Connect again" })[0],
  ).toBeTruthy();

  signIn({ state: "expiring", expiresAt, latest: true });
  expect(
    screen.getByText(/June 25, 2027 at the latest.*does not know the day/),
  ).toBeTruthy();
});

test("asks only once for a new sign-in when the connection has ended", () => {
  signIn({ state: "lost", latest: false, lostAt: "2027-06-25T12:00:00Z" });
  renderBanners();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(screen.getByText(/not recorded since June 25, 2027/)).toBeTruthy();
});
