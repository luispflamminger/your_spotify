import { Button, LinearProgress } from "@mui/material";
import { useEffect, useRef, useState } from "react";

import Text from "../../../../components/Text";
import { startImport } from "../../../../services/redux/modules/import/thunk";
import { ImporterStateType } from "../../../../services/redux/modules/import/types";
import { useAppDispatch } from "../../../../services/redux/tools";

import s from "./index.module.css";

interface ImportButtonProps {
  type: ImporterStateType;
  files: FileList;
}

export default function ImportButton({ type, files }: ImportButtonProps) {
  const dispatch = useAppDispatch();
  // Fraction of the upload that is done, or null when no upload runs.
  const [uploaded, setUploaded] = useState<number | null>(null);
  const abortController = useRef<AbortController | null>(null);

  // Stop the upload when the button goes away, for example when the user
  // selects the other import type.
  useEffect(() => () => abortController.current?.abort(), []);

  const onImport = async () => {
    abortController.current = new AbortController();
    setUploaded(0);
    await dispatch(
      startImport({
        type,
        files,
        onUploadProgress: setUploaded,
        signal: abortController.current.signal,
      }),
    ).catch(console.error);
    setUploaded(null);
  };

  if (uploaded === null) {
    return (
      <div className={s.importButton}>
        <Button variant="contained" onClick={onImport}>
          Import
        </Button>
      </div>
    );
  }

  // The server reads all files before it answers, which can take a minute.
  const message =
    uploaded < 1
      ? `Uploading files (${Math.floor(uploaded * 100)}%)`
      : "Reading the files on the server";

  return (
    <div className={s.importButton}>
      <Text className={s.uploadProgress} size="normal">
        {message}
      </Text>
      <LinearProgress
        variant={uploaded < 1 ? "determinate" : "indeterminate"}
        value={uploaded * 100}
      />
    </div>
  );
}
