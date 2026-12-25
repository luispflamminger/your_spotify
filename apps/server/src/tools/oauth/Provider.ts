import { spotifyHttpClientFactory } from "../apis/queuedHttpClient.providers";
import { HttpError, QueuedHttpClient } from "../apis/queueHttpClient";
import { generateRandomString } from "../crypto";
import { getWithDefault } from "../env";
import { credentials } from "./credentials";

const ACCOUNTS_URL = getWithDefault(
  "SPOTIFY_ACCOUNTS_URL",
  "https://accounts.spotify.com",
);

/** The user must sign in again: the refresh token has expired or is revoked. */
export class InvalidGrantError extends Error {}

function isInvalidGrant(e: unknown) {
  if (!(e instanceof HttpError) || e.status !== 400) {
    return false;
  }
  try {
    return JSON.parse(e.body)?.error === "invalid_grant";
  } catch {
    return false;
  }
}

export interface Provider {
  getRedirect(): Promise<{ url: string; state: string }>;
  exchangeCode(
    code: string,
    state: string,
  ): Promise<{
    accessToken: string;
    refreshToken?: string;
    expiresIn: number;
    scopes: string[];
  }>;
  /** Throws an InvalidGrantError if Spotify does not accept the token. */
  refresh(
    refreshToken: string,
  ): Promise<{ accessToken: string; refreshToken?: string; expiresIn: number }>;
  getHttpClient(
    accessToken: string,
    getAccessToken?: () => Promise<string>,
  ): QueuedHttpClient;
}

export class Spotify implements Provider {
  private readonly client = spotifyHttpClientFactory.createClient({});

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly scopes: string,
    private readonly redirectUri: string,
  ) {}

  async getRedirect() {
    const authorizeUrl = new URL(`${ACCOUNTS_URL}/authorize`);
    const state = generateRandomString(32);

    authorizeUrl.searchParams.append("client_id", this.clientId);
    authorizeUrl.searchParams.append("response_type", "code");
    authorizeUrl.searchParams.append("redirect_uri", this.redirectUri);
    authorizeUrl.searchParams.append("state", state);
    authorizeUrl.searchParams.append("scope", this.scopes);

    return { url: authorizeUrl.toString(), state };
  }

  async exchangeCode(code: string, state: string) {
    const { data } = await this.client.post(`${ACCOUNTS_URL}/api/token`, {
      params: {
        grant_type: "authorization_code",
        code,
        redirect_uri: this.redirectUri,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        state,
      },
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: Date.now() + data.expires_in * 1000,
      scopes: ((data.scope as string | undefined) ?? "")
        .split(" ")
        .filter(Boolean),
    };
  }

  async refresh(refresh: string) {
    const { data } = await this.client
      .post(`${ACCOUNTS_URL}/api/token`, {
        params: { grant_type: "refresh_token", refresh_token: refresh },
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Basic ${Buffer.from(
            `${this.clientId}:${this.clientSecret}`,
          ).toString("base64")}`,
        },
      })
      .catch((e) => {
        throw isInvalidGrant(e) ? new InvalidGrantError() : e;
      });

    return {
      accessToken: data.access_token as string,
      // Only when Spotify replaces the token. The old one does not work then.
      ...(data.refresh_token
        ? { refreshToken: data.refresh_token as string }
        : {}),
      expiresIn: Date.now() + data.expires_in * 1000,
    };
  }

  /**
   * Returns a client that uses `accessToken`. Requests that had to wait for
   * a rate limit or quota use the token from `getAccessToken` instead.
   */
  getHttpClient(accessToken: string, getAccessToken?: () => Promise<string>) {
    const authorization = (token: string) => ({
      Authorization: `Bearer ${token}`,
    });
    return spotifyHttpClientFactory.createClient(
      authorization(accessToken),
      getAccessToken && (async () => authorization(await getAccessToken())),
    );
  }
}

export const spotifyProvider = new Spotify(
  credentials.spotify.public,
  credentials.spotify.secret,
  credentials.spotify.scopes,
  credentials.spotify.redirectUri,
);
