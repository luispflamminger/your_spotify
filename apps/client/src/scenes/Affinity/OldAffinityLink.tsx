import { useEffect } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";

import { queryToIntervalDetail } from "../../services/intervals";
import { setDataInterval } from "../../services/redux/modules/user/reducer";
import { intervalDetailToRedux } from "../../services/redux/modules/user/utils";
import { useAppDispatch } from "../../services/redux/tools";

const OLD_INTERVAL_PREFIX = "c";

/**
 * In older versions, the result of a comparison had its own page, for example
 * /collaborative/top/songs/minima?ids=…&cname=This+year. Such links may be in
 * bookmarks and messages.
 */
export default function OldAffinityLink() {
  const dispatch = useAppDispatch();
  const { kind = "", mode = "" } = useParams();
  const [query] = useSearchParams();

  useEffect(() => {
    dispatch(
      setDataInterval(
        intervalDetailToRedux(
          queryToIntervalDetail(query, OLD_INTERVAL_PREFIX),
        ),
      ),
    );
    // The target page does not have these fields any more.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  const target = new URLSearchParams({
    ids: query.get("ids") ?? "",
    type: kind,
    mode,
  });
  return <Navigate to={`/collaborative/affinity?${target}`} replace />;
}
