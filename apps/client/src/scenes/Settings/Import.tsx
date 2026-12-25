import { UploadFileOutlined } from "@mui/icons-material";
import clsx from "clsx";
import { DragEvent, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";

import { api } from "../../services/apis/api";
import { DateFormatter } from "../../services/date";
import { selectImportStates } from "../../services/redux/modules/import/selector";
import {
  cleanupImport,
  getImports,
  retryImport,
  startImport,
} from "../../services/redux/modules/import/thunk";
import {
  ImporterState,
  ImporterStateStatus,
  ImporterStateType,
} from "../../services/redux/modules/import/types";
import { useAppDispatch } from "../../services/redux/tools";
import {
  Button,
  Chip,
  formatCount,
  formatPlural,
  Progress,
  Section,
  Segmented,
  Skeleton,
} from "../../ui";
import { SettingList, SettingRow } from "./SettingRow";

import s from "./index.module.css";

const REFRESH_MS = 2000;
/** Shorter waits are normal between requests and need no notice. */
const MIN_RATE_LIMIT_NOTICE_MS = 60_000;

const PRIVACY_PAGE = "https://www.spotify.com/account/privacy/";

const TYPES = {
  [ImporterStateType.fullPrivacy]: {
    label: "Extended history",
    request: "Extended streaming history",
    duration: "up to 30 days",
    prefix: "Streaming_History_Audio",
    note: "All plays since the first day of your account.",
  },
  [ImporterStateType.privacy]: {
    label: "Account data",
    request: "Account data",
    duration: "a few days",
    prefix: "StreamingHistory",
    note: "Only the plays of the last year, and without the exact songs.",
  },
};

const STATUS: Record<ImporterStateStatus, string> = {
  progress: "Running",
  success: "Finished",
  failure: "Failed",
  "failure-removed": "Failed, files removed",
};

export function ImportSettings() {
  const dispatch = useAppDispatch();
  const imports = useSelector(selectImportStates);
  const running = imports?.find((entry) => entry.status === "progress");

  useEffect(() => {
    dispatch(getImports(true)).catch(console.error);
  }, [dispatch]);

  return (
    <>
      <Section
        title="Import your history"
        description="Spotify gives you a copy of everything you ever played. With it, your statistics go back to the first day.">
        {!imports ? (
          <Skeleton height={320} />
        ) : running ? (
          <RunningImport state={running} />
        ) : (
          <NewImport />
        )}
      </Section>
      {imports && imports.length > 0 && <PastImports imports={imports} />}
    </>
  );
}

function RunningImport({ state }: { state: ImporterState }) {
  const dispatch = useAppDispatch();
  const [waitUntil, setWaitUntil] = useState<Date>();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    // A refresh that still waits for the server must not start the next one.
    let active = true;
    async function refresh() {
      await dispatch(getImports(true)).catch(console.error);
      const until = await api
        .getImportRateLimit()
        .then(({ data }) => data.rateLimitedUntil)
        .catch(() => null);
      if (active) {
        setWaitUntil(until ? new Date(until) : undefined);
        timer = setTimeout(refresh, REFRESH_MS);
      }
    }
    timer = setTimeout(refresh, REFRESH_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [dispatch]);

  return (
    <div className={s.progress}>
      <Progress
        label="Importing your plays"
        value={state.total > 0 ? state.current / state.total : undefined}
        detail={`${formatCount(state.current)} of ${formatCount(state.total)}`}
      />
      <p className={s.note}>
        You can leave this page. The import continues on the server.
      </p>
      {waitUntil &&
        waitUntil.getTime() - Date.now() > MIN_RATE_LIMIT_NOTICE_MS && (
          <p className={s.warning} role="status">
            Spotify limits the requests of this server until{" "}
            {DateFormatter.toMinuteHourDayMonthYear(waitUntil)}. The import then
            continues by itself.
          </p>
        )}
    </div>
  );
}

function NewImport() {
  const dispatch = useAppDispatch();
  const [type, setType] = useState(ImporterStateType.fullPrivacy);
  const [files, setFiles] = useState<File[]>([]);
  const [isOver, setIsOver] = useState(false);
  /** Part of the upload that is done. Without a value, no upload runs. */
  const [uploaded, setUploaded] = useState<number>();
  const abort = useRef<AbortController>(undefined);
  const { request, duration, prefix, note } = TYPES[type];
  const wrongFiles = files.filter((file) => !file.name.startsWith(prefix));

  // Stops the upload when the user leaves the page.
  useEffect(() => () => abort.current?.abort(), []);

  function drop(event: DragEvent) {
    event.preventDefault();
    setIsOver(false);
    setFiles([...event.dataTransfer.files]);
  }

  async function upload() {
    abort.current = new AbortController();
    setUploaded(0);
    await dispatch(
      startImport({
        type,
        files,
        onUploadProgress: setUploaded,
        signal: abort.current.signal,
      }),
    );
    setUploaded(undefined);
  }

  if (uploaded !== undefined) {
    return (
      <div className={s.progress}>
        <Progress
          label={
            uploaded < 1 ? "Uploading the files" : "The server reads the files"
          }
          value={uploaded < 1 ? uploaded : undefined}
          detail={
            uploaded < 1 ? `${Math.floor(uploaded * 100)}%` : "Up to a minute"
          }
        />
        <p className={s.note}>Keep this page open until the import starts.</p>
      </div>
    );
  }

  return (
    <div className={s.import}>
      <Segmented
        label="Kind of data"
        value={type}
        onChange={(value) => {
          setType(value);
          setFiles([]);
        }}
        options={[ImporterStateType.fullPrivacy, ImporterStateType.privacy].map(
          (value) => ({ value, label: TYPES[value].label }),
        )}
      />
      <p className={s.note}>{note}</p>
      <ol className={s.steps}>
        <li>
          Request “{request}” on the{" "}
          <a href={PRIVACY_PAGE} target="_blank" rel="noreferrer">
            privacy page of Spotify
          </a>
          . They send it by mail after {duration}.
        </li>
        <li>Unpack the archive that you receive.</li>
        <li>
          Choose all files whose name starts with <code>{prefix}</code>.
        </li>
      </ol>
      <label
        className={clsx(s.drop, { [s.over!]: isOver })}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={drop}>
        <input
          type="file"
          accept=".json"
          multiple
          onChange={(event) => setFiles([...(event.target.files ?? [])])}
        />
        <UploadFileOutlined />
        <strong>Choose files, or drop them here</strong>
        <span>{prefix}….json</span>
      </label>
      {files.length > 0 && (
        <>
          <ul className={s.files} aria-label="Chosen files">
            {files.map((file) => (
              <li
                key={file.name}
                className={clsx({ [s.warning!]: wrongFiles.includes(file) })}>
                {file.name}
              </li>
            ))}
          </ul>
          {wrongFiles.length > 0 && (
            <p className={s.warning} role="alert">
              {formatPlural(wrongFiles.length, "file")} with another name than{" "}
              {prefix}. The import may not work.
            </p>
          )}
          <Button variant="primary" onClick={upload}>
            Import {formatPlural(files.length, "file")}
          </Button>
        </>
      )}
    </div>
  );
}

function PastImports({ imports }: { imports: ImporterState[] }) {
  const dispatch = useAppDispatch();
  return (
    <Section title="Earlier imports">
      <SettingList>
        {imports.map((entry) => (
          <SettingRow
            key={entry._id}
            label={DateFormatter.toLongDate(new Date(entry.createdAt))}
            description={`${
              Object.entries(TYPES).find(([type]) => type === entry.type)?.[1]
                .label ?? entry.type
            }, ${formatCount(entry.current)} of ${formatCount(entry.total)} plays`}>
            <Chip>{STATUS[entry.status]}</Chip>
            {entry.status === "failure" && (
              <>
                <Button
                  size="sm"
                  onClick={() => dispatch(retryImport(entry._id))}>
                  Try again
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => dispatch(cleanupImport(entry._id))}>
                  Remove files
                </Button>
              </>
            )}
          </SettingRow>
        ))}
      </SettingList>
    </Section>
  );
}
