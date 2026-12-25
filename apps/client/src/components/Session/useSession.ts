import { useEffect } from "react";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";

import {
  GLOBAL_INTERVAL_PREFIX,
  queryToIntervalDetail,
} from "../../services/intervals";
import { getAccounts } from "../../services/redux/modules/admin/thunk";
import { getSettings } from "../../services/redux/modules/settings/thunk";
import {
  setDataInterval,
  setPublicToken,
} from "../../services/redux/modules/user/reducer";
import {
  selectPublicToken,
  selectUser,
} from "../../services/redux/modules/user/selector";
import { checkLogged } from "../../services/redux/modules/user/thunk";
import { intervalDetailToRedux } from "../../services/redux/modules/user/utils";
import { useAppDispatch } from "../../services/redux/tools";

const LINK_FIELDS = [
  "token",
  ...["type", "start", "end", "name"].map(
    (field) => GLOBAL_INTERVAL_PREFIX + field,
  ),
];

/**
 * Finds out who uses the app: an account, or a guest whose link has a token.
 * Such a link can also have the time range, see useShareLink.
 */
export function useSession() {
  const dispatch = useAppDispatch();
  const userId = useSelector(selectUser)?._id;
  const publicToken = useSelector(selectPublicToken);
  const [query, setQuery] = useSearchParams();
  const urlToken = query.get("token");

  useEffect(() => {
    dispatch(
      setDataInterval(
        intervalDetailToRedux(
          queryToIntervalDetail(query, GLOBAL_INTERVAL_PREFIX),
        ),
      ),
    );
    if (LINK_FIELDS.some((field) => query.has(field))) {
      LINK_FIELDS.forEach((field) => query.delete(field));
      setQuery(query, { replace: true });
    }
    // Only the address that opened the app has these fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  useEffect(() => {
    async function start() {
      dispatch(setPublicToken(urlToken));
      await dispatch(checkLogged());
      await dispatch(getSettings());
    }
    if (!publicToken) {
      start().catch(console.error);
    }
    // The token disappears from the address after the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, publicToken]);

  useEffect(() => {
    if (userId) {
      dispatch(getAccounts()).catch(console.error);
    }
  }, [dispatch, userId]);
}
