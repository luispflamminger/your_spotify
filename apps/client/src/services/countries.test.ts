import { expect, test } from "vitest";

import { countryInText, countryName } from "./countries";

test("countries have an article where English needs one", () => {
  expect(countryInText("US")).toBe("the United States");
  expect(countryInText("NL")).toBe("the Netherlands");
  expect(countryInText("KR")).toBe("South Korea");
  expect(countryName("US")).toBe("United States");
  // Spotify writes this for an unknown country.
  expect(countryName("??")).toBe("??");
});
