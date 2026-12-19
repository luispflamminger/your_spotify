import { Button } from "@mui/material";
import { useState } from "react";

import Text from "../../../../components/Text";
import { ImporterStateType } from "../../../../services/redux/modules/import/types";
import ImportButton from "../ImportButton";

import s from "./index.module.css";

export default function Privacy() {
  const [files, setFiles] = useState<FileList | null>(null);

  const wrongFiles = (() => {
    if (!files) {
      return false;
    }
    return Array.from(Array(files.length).keys()).some(
      (i) => !files.item(i)?.name.startsWith("StreamingHistory"),
    );
  })();

  return (
    <div>
      <Text className={s.import} size="normal">
        Here you can import previous data from Spotify privacy data. You can
        request them{" "}
        <a
          target="_blank"
          href="https://www.spotify.com/us/account/privacy/"
          rel="noreferrer">
          here
        </a>
        . It usually takes a week for them to get back to you. Once received,
        upload here your files beginning with <code>StreamingHistory</code>.
      </Text>
      <label htmlFor="contained-button-file">
        <input
          accept=".json"
          id="contained-button-file"
          multiple
          type="file"
          style={{ display: "none" }}
          onChange={(ev) => setFiles(ev.target.files)}
        />
        <Button component="span">
          Select your StreamingHistoryX.json files
        </Button>
      </label>
      {files &&
        Array.from(Array(files.length).keys()).map((i) => (
          <Text key={i} element="div" size="normal">
            {files.item(i)?.name}
          </Text>
        ))}
      {wrongFiles && (
        <Text className={s.alert} size="normal">
          Some file do not being with <code>StreamingHistory</code>, import
          might not work
        </Text>
      )}
      {files && !wrongFiles && (
        <Text className={s.noalert} size="normal">
          Everything looks fine for the import to work
        </Text>
      )}
      {files && <ImportButton type={ImporterStateType.privacy} files={files} />}
    </div>
  );
}
