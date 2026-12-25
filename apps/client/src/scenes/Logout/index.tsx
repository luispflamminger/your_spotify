import { useEffect } from "react";

import { ScreenMessage } from "../../components/ScreenMessage";
import { api } from "../../services/apis/api";
import { useNavigate } from "../../services/hooks/useNavigate";
import { logout } from "../../services/redux/modules/user/reducer";
import { useAppDispatch } from "../../services/redux/tools";
import { LocalStorage, REMEMBER_ME_KEY } from "../../services/storage";

export default function Logout() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  useEffect(() => {
    async function run() {
      // Without this, the login page would sign the user in again.
      LocalStorage.delete(REMEMBER_ME_KEY);
      await api.logout().catch(console.error);
      dispatch(logout());
      navigate("/login");
    }
    void run();
  }, [navigate, dispatch]);

  return <ScreenMessage title="Logging you out…" />;
}
