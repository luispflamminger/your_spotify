import { alertMessage } from "../../services/redux/modules/message/reducer";
import { useAppDispatch } from "../../services/redux/tools";

/** Tells the user the result of an action. */
export function useMessage() {
  const dispatch = useAppDispatch();
  return (level: "success" | "error", message: string) => {
    dispatch(alertMessage({ level, message }));
  };
}
