import { Button } from "@mui/material";
import { useRef, useState } from "react";

import Text from "../../../../components/Text";
import { ImporterStateType } from "../../../../services/redux/modules/import/types";
import ImportButton from "../ImportButton";

import s from "./index.module.css";

// The older exports of Spotify are named "endsong_0.json".
const HISTORY_FILE = /^(Streaming_History_|endsong)/;

export default function FullPrivacy() {
  const [files, setFiles] = useState<FileList | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const names = Array.from(files ?? [], (file) => file.name);
  const wrongFiles = names.filter((name) => !HISTORY_FILE.test(name));

  return (
    <div>
      <Text className={s.import} size="normal">
        Imports every play since you opened your Spotify account. Request the
        “Extended streaming history” on the{" "}
        <a
          target="_blank"
          href="https://www.spotify.com/account/privacy/"
          rel="noreferrer">
          privacy page of Spotify
        </a>
        . Spotify sends it by email, which can take up to 30 days. Unpack the
        file and select all files beginning with <code>Streaming_History</code>{" "}
        or <code>endsong</code>.
      </Text>
      <Text className={s.import} size="normal">
        The import takes a few minutes at most. Your plays, songs, artists and
        albums are there at once. Covers and other details follow over the next
        weeks, beginning with the music you hear most.
      </Text>
      <input
        ref={input}
        accept=".json"
        multiple
        type="file"
        hidden
        onChange={(ev) => setFiles(ev.target.files)}
      />
      <Button onClick={() => input.current?.click()}>
        Select your history files
      </Button>
      {names.map((name) => (
        <Text key={name} element="div" size="normal">
          {name}
        </Text>
      ))}
      {wrongFiles.length > 0 && (
        <Text className={s.alert} size="normal">
          The extended streaming history has no files with these names, so the
          import may fail: {wrongFiles.join(", ")}
        </Text>
      )}
      {files && (
        <ImportButton type={ImporterStateType.fullPrivacy} files={files} />
      )}
    </div>
  );
}
