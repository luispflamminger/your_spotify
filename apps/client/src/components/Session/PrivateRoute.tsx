import { ReactNode } from "react";
import { useSelector } from "react-redux";
import { Navigate } from "react-router-dom";

import {
  selectLoaded,
  selectUser,
} from "../../services/redux/modules/user/selector";
import { PageSkeleton } from "../PageSkeleton";

/** Shows a page only to signed-in users and guests. */
export function PrivateRoute({ children }: { children: ReactNode }) {
  const user = useSelector(selectUser);
  const loaded = useSelector(selectLoaded);
  if (!loaded) {
    return <PageSkeleton />;
  }
  return user ? children : <Navigate to="/login" replace />;
}
