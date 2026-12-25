import { ExpandMore } from "@mui/icons-material";
import clsx from "clsx";
import { ComponentProps, ReactNode, useId } from "react";

import s from "./fields.module.css";

type SelectProps = ComponentProps<"select"> & {
  /** Name of the choice. Only screen readers get it. */
  label: string;
  icon?: ReactNode;
};

/** Chooses one of many options. Give it <option> elements. */
export function Select({ label, icon, className, ...other }: SelectProps) {
  return (
    <span className={clsx(s.select, { [s.withicon!]: icon }, className)}>
      {icon}
      <select aria-label={label} {...other} />
      <ExpandMore />
    </span>
  );
}

type TextFieldProps = Omit<ComponentProps<"input">, "onChange"> & {
  label: string;
  hideLabel?: boolean;
  hint?: ReactNode;
  icon?: ReactNode;
  onChange?: (value: string) => void;
};

export function TextField({
  label,
  hideLabel,
  hint,
  icon,
  className,
  onChange,
  ...other
}: TextFieldProps) {
  const id = useId();
  return (
    <div className={clsx(s.field, className)}>
      {!hideLabel && <label htmlFor={id}>{label}</label>}
      <span className={s.box}>
        {icon}
        <input
          id={id}
          aria-label={hideLabel ? label : undefined}
          onChange={(event) => onChange?.(event.target.value)}
          {...other}
        />
      </span>
      {hint && <small>{hint}</small>}
    </div>
  );
}

interface ProgressProps {
  label: ReactNode;
  /** From 0 to 1. Without a value, the end is not known. */
  value?: number;
  /** For example "1,200 of 4,000 plays". */
  detail?: ReactNode;
}

export function Progress({ label, value, detail }: ProgressProps) {
  const id = useId();
  return (
    <div className={s.progress}>
      <div>
        <span id={id}>{label}</span>
        {detail && <span className={s.progressdetail}>{detail}</span>}
      </div>
      <progress value={value} aria-labelledby={id} />
    </div>
  );
}
