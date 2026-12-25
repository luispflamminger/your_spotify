import { useEffect, useState } from "react";
import { useSelector } from "react-redux";

import { LogoMark } from "../../../components/Layout/Logo";
import { useNavigate } from "../../../services/hooks/useNavigate";
import { selectUser } from "../../../services/redux/modules/user/selector";
import { LocalStorage, REMEMBER_ME_KEY } from "../../../services/storage";
import { getSpotifyLogUrl } from "../../../services/tools";
import { Switch } from "../../../ui";

import s from "../index.module.css";

/** Heights of the bars in the record behind the text, in percent. */
const BARS = [
  18, 34, 27, 52, 40, 68, 47, 82, 60, 95, 71, 88, 56, 74, 44, 63, 36, 50, 24,
  39, 16, 29,
];

export default function Login() {
  const navigate = useNavigate();
  const user = useSelector(selectUser);
  const [rememberMe, setRememberMe] = useState(
    LocalStorage.get(REMEMBER_ME_KEY) === "true",
  );

  useEffect(() => {
    if (user) {
      navigate("/");
    } else if (LocalStorage.get(REMEMBER_ME_KEY) === "true") {
      window.location.href = getSpotifyLogUrl();
    }
  }, [navigate, user]);

  function onRememberMe(checked: boolean) {
    setRememberMe(checked);
    if (checked) {
      LocalStorage.set(REMEMBER_ME_KEY, "true");
    } else {
      LocalStorage.delete(REMEMBER_ME_KEY);
    }
  }

  return (
    <div className={s.root}>
      <div className={s.bars} aria-hidden>
        {BARS.map((height, index) => (
          <span
            key={index}
            style={{
              height: `${height}%`,
              animationDelay: `${index * 40}ms, ${index * -330}ms`,
            }}
          />
        ))}
      </div>
      <div className={s.content}>
        <p className={s.brand}>
          <LogoMark size={36} /> Your Spotify
        </p>
        <h1>Everything you ever played.</h1>
        <p>
          Your listening history on your own server: every play, every year,
          every detour.
        </p>
        <a className={s.link} href={getSpotifyLogUrl()}>
          Log in with Spotify
        </a>
        <Switch
          label="Remember me"
          checked={rememberMe}
          onChange={onRememberMe}
        />
      </div>
    </div>
  );
}
