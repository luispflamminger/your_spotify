import { ReactNode } from "react";

import { LogoMark } from "../Layout/Logo";

import s from "./index.module.css";

interface ScreenMessageProps {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

/** A whole screen with one message, for example "Page not found". */
export function ScreenMessage({ title, children, action }: ScreenMessageProps) {
  return (
    <div className={s.root}>
      <LogoMark size={44} />
      <h1>{title}</h1>
      {children && <div className={s.text}>{children}</div>}
      {action}
    </div>
  );
}
