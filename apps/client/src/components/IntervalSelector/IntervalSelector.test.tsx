import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { allIntervals, IntervalDetail } from "../../services/intervals";
import store from "../../services/redux";
import { checkLogged } from "../../services/redux/modules/user/thunk";
import { User } from "../../services/redux/modules/user/types";
import { Timesplit } from "../../services/types";
import { IntervalSelector } from "./IntervalSelector";

const thisYear = new Date().getFullYear();

beforeEach(() => {
  const user = {
    firstListenedAt: `${thisYear - 2}-05-01T00:00:00.000Z`,
    settings: {},
  } as User;
  store.dispatch(checkLogged.fulfilled(user, "test"));
});

afterEach(() => {
  store.dispatch(checkLogged.fulfilled(null, "test"));
});

function setUp(value: IntervalDetail) {
  const onChange = vi.fn<(detail: IntervalDetail) => void>();
  render(
    <Provider store={store}>
      <IntervalSelector value={value} onChange={onChange} />
    </Provider>,
  );
  const select = screen.getByRole<HTMLSelectElement>("combobox", {
    name: "Time range",
  });
  return { onChange, select };
}

test("offers the presets and each past year with plays", async () => {
  const { onChange, select } = setUp(allIntervals[0]!);

  expect(select.selectedOptions[0]!.textContent).toBe(allIntervals[0]!.name);
  await userEvent.selectOptions(select, String(thisYear - 2));

  const detail = onChange.mock.calls[0]![0];
  expect(detail.type === "custom" && detail.interval).toMatchObject({
    start: new Date(thisYear - 2, 0, 1),
    end: new Date(thisYear - 2, 11, 31, 23, 59, 59, 999),
  });
  expect(
    screen.queryByRole("option", { name: String(thisYear - 3) }),
  ).toBeNull();
});

test("recognises a year that comes from the address", () => {
  const { select } = setUp({
    type: "custom",
    name: "custom",
    interval: {
      start: new Date(thisYear - 1, 0, 1),
      end: new Date(thisYear - 1, 11, 31, 23, 59, 59, 999),
      timesplit: Timesplit.month,
    },
  });

  expect(select.selectedOptions[0]!.textContent).toBe(String(thisYear - 1));
});
