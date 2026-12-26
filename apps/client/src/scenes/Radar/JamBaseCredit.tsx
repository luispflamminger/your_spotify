import s from "./concerts.module.css";

/** JamBase asks for this link wherever its concerts are shown. */
export function JamBaseCredit() {
  return (
    <p className={s.credit}>
      Concert data by{" "}
      <a href="https://www.jambase.com" target="_blank" rel="nofollow">
        JamBase
      </a>
    </p>
  );
}
