import { ReactNode } from "react";

import s from "./index.module.css";

interface SettingRowProps {
  label: ReactNode;
  description?: ReactNode;
  /** The value, or a control to change it. */
  children: ReactNode;
}

/** One line of the settings. */
export function SettingRow({ label, description, children }: SettingRowProps) {
  return (
    <div className={s.row}>
      <div>
        <strong>{label}</strong>
        {description && <p>{description}</p>}
      </div>
      <div className={s.value}>{children}</div>
    </div>
  );
}

/** Lines that belong together. */
export function SettingList({ children }: { children: ReactNode }) {
  return <div className={s.list}>{children}</div>;
}
