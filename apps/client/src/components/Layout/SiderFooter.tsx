import { IosShare, Logout } from "@mui/icons-material";
import { useEffect } from "react";
import { CopyToClipboard } from "react-copy-to-clipboard";
import { useSelector } from "react-redux";

import { useShareLink } from "../../services/hooks/hooks";
import { alertMessage } from "../../services/redux/modules/message/reducer";
import { selectUpdateAvailable } from "../../services/redux/modules/settings/selector";
import { getVersion } from "../../services/redux/modules/settings/thunk";
import {
  selectIsPublic,
  selectUser,
} from "../../services/redux/modules/user/selector";
import { useAppDispatch } from "../../services/redux/tools";
import { Button, LinkButton } from "../../ui";

import s from "./index.module.css";

export function SiderFooter() {
  const dispatch = useAppDispatch();
  const user = useSelector(selectUser);
  const isPublic = useSelector(selectIsPublic);
  const updateAvailable = useSelector(selectUpdateAvailable);
  const shareLink = useShareLink();

  useEffect(() => {
    dispatch(getVersion()).catch(console.error);
  }, [dispatch]);

  if (!user) {
    return null;
  }

  const shareButton = (
    <Button
      variant="ghost"
      size="sm"
      icon={<IosShare />}
      aria-label="Share this page"
      title="Share this page"
      onClick={
        shareLink
          ? undefined
          : () =>
              dispatch(
                alertMessage({
                  level: "info",
                  message: "Create a public link in the settings first",
                }),
              )
      }
    />
  );

  return (
    <div className={s.footer}>
      <span>
        {user.username}
        {updateAvailable && <small>Update available</small>}
      </span>
      {shareLink ? (
        <CopyToClipboard
          text={shareLink}
          onCopy={() =>
            dispatch(
              alertMessage({
                level: "success",
                message: "Copied a public link to this page",
              }),
            )
          }>
          {shareButton}
        </CopyToClipboard>
      ) : (
        shareButton
      )}
      {!isPublic && (
        <LinkButton
          to="/logout"
          variant="ghost"
          size="sm"
          icon={<Logout />}
          aria-label="Log out"
          title="Log out"
        />
      )}
    </div>
  );
}
