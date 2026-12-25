import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { Segmented } from "./controls";
import { Menu } from "./Menu";

test("Segmented is a group of radio buttons", async () => {
  const onChange = vi.fn();
  render(
    <Segmented
      label="Rank by"
      value="count"
      options={[
        { value: "count", label: "Plays" },
        { value: "duration", label: "Time" },
      ]}
      onChange={onChange}
    />,
  );

  expect(screen.getByRole("radiogroup", { name: "Rank by" })).toBeTruthy();
  expect(
    screen.getByRole<HTMLInputElement>("radio", { name: "Plays" }).checked,
  ).toBe(true);
  await userEvent.click(screen.getByRole("radio", { name: "Time" }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith("duration");
});

test("Menu names its button, and has no items while it is closed", () => {
  render(
    <Menu
      label="More for Blue Monday"
      actions={[{ label: "Play", onSelect: vi.fn() }]}
    />,
  );

  const button = screen.getByRole("button", { name: "More for Blue Monday" });
  expect(button.getAttribute("aria-haspopup")).toBe("menu");
  expect(screen.queryByText("Play")).toBeNull();
});
