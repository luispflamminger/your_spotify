import {
  CircularProgress,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";

import Text from "../../../components/Text";
import TitleCard from "../../../components/TitleCard";
import { api } from "../../../services/apis/api";
import { selectImportStates } from "../../../services/redux/modules/import/selector";
import { getImports } from "../../../services/redux/modules/import/thunk";
import { ImporterStateType } from "../../../services/redux/modules/import/types";
import { useAppDispatch } from "../../../services/redux/tools";
import { formatCount, formatPlural } from "../../../ui";
import FullPrivacy from "./FullPrivacy";
import ImportHistory from "./ImportHistory";
import MetadataStatus from "./MetadataStatus";
import Privacy from "./Privacy";

import s from "./index.module.css";

const ImportTypeToComponent: Record<ImporterStateType, any> = {
  privacy: { label: "Account data", component: Privacy },
  "full-privacy": {
    label: "Extended streaming history",
    component: FullPrivacy,
  },
};

const REFRESH_IF_RUNNING_INTERVAL = 2000;
// Shorter waits are normal between requests and need no notice.
const MIN_RATE_LIMIT_NOTICE_MS = 60 * 1000;

export default function Importer() {
  const dispatch = useAppDispatch();
  const imports = useSelector(selectImportStates);
  const [importType, setImportType] = useState<ImporterStateType>(
    ImporterStateType.fullPrivacy,
  );
  const [rateLimitedUntil, setRateLimitedUntil] = useState<Date | null>(null);

  // eslint-disable-next-line react-no-manual-memo/no-hook-memo
  const fetch = useCallback(
    (force = false) => dispatch(getImports(force)).catch(console.error),
    [dispatch],
  );

  useEffect(() => {
    fetch().catch(console.error);
  }, [fetch]);

  const running = imports?.find((st) => st.status === "progress");
  const Component = importType
    ? ImportTypeToComponent[importType].component
    : null;

  const isAtLeastOneImportRunning = Boolean(running);

  const timeout = useRef<NodeJS.Timeout | undefined>(undefined);

  useEffect(() => {
    if (!isAtLeastOneImportRunning) {
      return;
    }
    // Set by the cleanup: a refresh that is still waiting for the server
    // must not start the next one.
    let cancelled = false;
    async function refresh() {
      await fetch(true).catch(console.error);
      const rateLimit = await api
        .getImportRateLimit()
        .then(({ data }) => data.rateLimitedUntil)
        .catch(console.error);
      if (cancelled) {
        return;
      }
      setRateLimitedUntil(rateLimit ? new Date(rateLimit) : null);
      timeout.current = setTimeout(refresh, REFRESH_IF_RUNNING_INTERVAL);
    }

    timeout.current = setTimeout(refresh, REFRESH_IF_RUNNING_INTERVAL);

    return () => {
      cancelled = true;
      clearTimeout(timeout.current);
      setRateLimitedUntil(null);
    };
  }, [fetch, isAtLeastOneImportRunning]);

  // Only this import needs requests to Spotify.
  const showRateLimit =
    running?.type === ImporterStateType.privacy &&
    rateLimitedUntil !== null &&
    rateLimitedUntil.getTime() - Date.now() > MIN_RATE_LIMIT_NOTICE_MS;

  if (!imports) {
    return <CircularProgress />;
  }

  return (
    <TitleCard title="Import data">
      <div>
        {running && (
          <div>
            <Text className={s.progress} size="normal">
              Importing {formatCount(running.current)} of{" "}
              {formatPlural(running.total, "play")}
            </Text>
            <LinearProgress
              style={{ width: "100%" }}
              variant="determinate"
              value={(running.current / running.total) * 100}
            />
            {showRateLimit && (
              <Text className={s.rateLimit} size="normal">
                Spotify limits the requests of this server. Requests to Spotify,
                also those of this import, wait until{" "}
                {rateLimitedUntil.toLocaleString()}. The import then continues
                by itself.
              </Text>
            )}
          </div>
        )}
      </div>
      {!running && (
        <div>
          <FormControl className={s.selectimport}>
            <InputLabel id="import-type-select">Import type</InputLabel>
            <Select
              labelId="import-type-select"
              value={importType}
              label="Import type"
              onChange={(ev) =>
                setImportType(ev.target.value as ImporterStateType)
              }>
              {Object.values(ImporterStateType).map((typ) => (
                <MenuItem value={typ} key={typ}>
                  {ImportTypeToComponent[typ].label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {Component && <Component />}
        </div>
      )}
      <MetadataStatus importRunning={isAtLeastOneImportRunning} />
      {imports.length > 0 && <ImportHistory />}
    </TitleCard>
  );
}
