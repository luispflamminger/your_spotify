import { createUser, storeInUser } from "../src/database";

/** Creates a signed-in user, whose requests go to the fake Spotify server. */
export async function createTestUser(name = "tester") {
  const user = await createUser(name, `spotify-${name}`, true);
  await storeInUser("_id", user._id, {
    accessToken: "fake-access-token",
    refreshToken: "fake-refresh-token",
    expiresIn: Date.now() + 60 * 60 * 1000,
  });
  return { user, userId: user._id.toString() };
}
