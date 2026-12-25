import clsx from "clsx";
import { ReactNode, useEffect, useId, useRef } from "react";
import { NavLink, useLocation } from "react-router-dom";

import s from "./controls.module.css";

interface SegmentedProps<V extends string> {
  label: string;
  value: V;
  options: { value: V; label: ReactNode }[];
  onChange: (value: V) => void;
  size?: "sm" | "md";
}

/** Chooses one of two to five options. */
export function Segmented<V extends string>({
  label,
  value,
  options,
  onChange,
  size = "md",
}: SegmentedProps<V>) {
  const name = useId();
  return (
    <div
      className={clsx(s.segmented, { [s.small!]: size === "sm" })}
      role="radiogroup"
      aria-label={label}>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}

interface TabLinksProps {
  label: string;
  tabs: { to: string; label: ReactNode; count?: number; end?: boolean }[];
}

/** Tabs that are pages of their own, so that they have an address. */
export function TabLinks({ label, tabs }: TabLinksProps) {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  const counts = tabs.map((tab) => tab.count ?? 0).join();

  // On a phone, the active tab can be outside of the visible part. A count
  // that arrives later moves the tabs again.
  useEffect(() => {
    const active = ref.current?.querySelector<HTMLElement>("[aria-current]");
    if (active) {
      ref.current!.scrollLeft =
        active.offsetLeft - (ref.current!.clientWidth - active.clientWidth) / 2;
    }
  }, [pathname, counts]);

  return (
    <nav ref={ref} className={s.tabs} aria-label={label}>
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) => clsx({ [s.active!]: isActive })}>
          {tab.label}
          {tab.count !== undefined && tab.count > 0 && (
            <span className={s.count}>{tab.count}</span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

interface ChipProps {
  children: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  icon?: ReactNode;
}

/** A short attribute. With `onClick`, a filter that is on or off. */
export function Chip({ children, selected, onClick, icon }: ChipProps) {
  const className = clsx(s.chip, { [s.selected!]: selected });
  return onClick ? (
    <button
      type="button"
      className={className}
      aria-pressed={selected}
      onClick={onClick}>
      {icon}
      {children}
    </button>
  ) : (
    <span className={className}>
      {icon}
      {children}
    </span>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: SwitchProps) {
  return (
    <label className={s.switch}>
      <span>
        <span className={s.switchlabel}>{label}</span>
        {description && <span className={s.hint}>{description}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

interface RangeProps {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Text for the current value, for example "30 songs". */
  display: string;
  onChange: (value: number) => void;
}

export function Range({
  label,
  value,
  display,
  onChange,
  ...limits
}: RangeProps) {
  return (
    <label className={s.range}>
      <span className={s.rangetexts}>
        <span>{label}</span>
        <output>{display}</output>
      </span>
      <input
        type="range"
        value={value}
        aria-valuetext={display}
        style={{
          backgroundSize: `${((value - limits.min) / (limits.max - limits.min)) * 100}% 100%`,
        }}
        onChange={(event) => onChange(Number(event.target.value))}
        {...limits}
      />
    </label>
  );
}
