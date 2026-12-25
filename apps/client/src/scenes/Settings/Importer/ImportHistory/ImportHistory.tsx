import { CircularProgress } from "@mui/material";
import { useSelector } from "react-redux";

import Text from "../../../../components/Text";
import ThreePoints from "../../../../components/ThreePoints";
import { DateFormatter } from "../../../../services/date";
import { selectImportStates } from "../../../../services/redux/modules/import/selector";
import {
  cleanupImport,
  retryImport,
} from "../../../../services/redux/modules/import/thunk";
import {
  ImporterStateStatus,
  ImporterStateType,
} from "../../../../services/redux/modules/import/types";
import { useAppDispatch } from "../../../../services/redux/tools";
import { compact } from "../../../../services/tools";
import { formatCount, formatPlural } from "../../../../ui";
import SettingLine from "../../SettingLine";

import s from "./index.module.css";

const statusToString: Record<ImporterStateStatus, string> = {
  "failure-removed": "Failed and cleaned",
  failure: "Failed",
  progress: "In progress",
  success: "Success",
};

const typeToString: Record<ImporterStateType, string> = {
  privacy: "account data",
  "full-privacy": "extended streaming history",
};

export default function ImportHistory() {
  const dispatch = useAppDispatch();
  const imports = useSelector(selectImportStates);

  const cleanImport = async (id: string) => {
    dispatch(cleanupImport(id)).catch(console.error);
  };

  const onRetry = async (id: string) => {
    await dispatch(retryImport(id));
  };

  if (!imports) {
    return <CircularProgress />;
  }

  return (
    <div className={s.importhistory}>
      <Text element="h3" size="big">
        Import history
      </Text>
      {imports.map((st) => (
        <SettingLine
          key={st._id}
          left={
            <Text size="normal">
              Import of {DateFormatter.listenedAt(new Date(st.createdAt))}
              <Text className={s.importertype} size="normal">
                from {typeToString[st.type]}
              </Text>
            </Text>
          }
          right={
            <div className={s.right}>
              <Text size="normal">
                {statusToString[st.status]} (
                {st.status === "success"
                  ? formatPlural(st.total, "play")
                  : `${formatCount(st.current)} of ${formatPlural(st.total, "play")}`}
                )
              </Text>
              <ThreePoints
                items={compact([
                  st.status === "failure"
                    ? { label: "Retry", onClick: () => onRetry(st._id) }
                    : undefined,
                  st.status === "failure"
                    ? {
                        label: "Clean up",
                        onClick: () => cleanImport(st._id),
                        style: "destructive",
                      }
                    : undefined,
                ])}
              />
            </div>
          }
        />
      ))}
    </div>
  );
}
