import { useSelector } from "react-redux";

import { setDataInterval } from "../../services/redux/modules/user/reducer";
import { selectIntervalDetail } from "../../services/redux/modules/user/selector";
import { intervalDetailToRedux } from "../../services/redux/modules/user/utils";
import { useAppDispatch } from "../../services/redux/tools";
import { IntervalSelector } from "./IntervalSelector";

/** Chooses the time range that all pages share. */
export function PageInterval() {
  const dispatch = useAppDispatch();
  const intervalDetail = useSelector(selectIntervalDetail);
  return (
    <IntervalSelector
      value={intervalDetail}
      onChange={(interval) =>
        dispatch(setDataInterval(intervalDetailToRedux(interval)))
      }
    />
  );
}
