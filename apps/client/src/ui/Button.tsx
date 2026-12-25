import clsx from "clsx";
import { ComponentProps, ReactNode } from "react";
import { Link } from "react-router-dom";

import s from "./Button.module.css";

interface ButtonStyle {
  /** One primary button per view. */
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
}

const classes = (
  { variant = "secondary", size = "md" }: ButtonStyle,
  iconOnly: boolean,
  className?: string,
) => clsx(s.root, s[variant], s[size], { [s.icononly!]: iconOnly }, className);

type ButtonProps = ComponentProps<"button"> & ButtonStyle & { busy?: boolean };

/** Give a button without text an `aria-label`. */
export function Button({
  variant,
  size,
  icon,
  busy,
  disabled,
  className,
  children,
  ...other
}: ButtonProps) {
  return (
    <button
      type="button"
      className={classes({ variant, size }, !children, className)}
      disabled={disabled || busy}
      aria-busy={busy}
      {...other}>
      {busy ? <span className={s.spinner} aria-hidden /> : icon}
      {children}
    </button>
  );
}

type LinkButtonProps = ComponentProps<typeof Link> & ButtonStyle;

/** Looks like a button, but goes to another page. */
export function LinkButton({
  variant,
  size,
  icon,
  className,
  children,
  ...other
}: LinkButtonProps) {
  return (
    <Link
      className={classes({ variant, size }, !children, className)}
      {...other}>
      {icon}
      {children}
    </Link>
  );
}

type AnchorButtonProps = ComponentProps<"a"> & ButtonStyle;

/** Looks like a button, but opens an address outside of the app. */
export function AnchorButton({
  variant,
  size,
  icon,
  className,
  children,
  ...other
}: AnchorButtonProps) {
  return (
    <a className={classes({ variant, size }, !children, className)} {...other}>
      {icon}
      {children}
    </a>
  );
}
