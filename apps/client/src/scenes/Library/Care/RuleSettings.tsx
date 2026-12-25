import {
  RuleId,
  RuleSettings as Settings,
} from "../../../services/apis/library";
import { formatPlural, Range, Switch } from "../../../ui";

interface RuleSettingsProps {
  rule: RuleId;
  settings: Settings;
  onChange: (settings: Settings) => void;
}

/** The settings of a rule. The limits are those of the server or narrower. */
export function RuleSettings({ rule, settings, onChange }: RuleSettingsProps) {
  const range = (
    name: string,
    label: string,
    limits: { min: number; max: number; step?: number },
    display: (value: number) => string,
  ) => {
    const value = settings[name] as number;
    return (
      <Range
        label={label}
        value={value}
        display={display(value)}
        onChange={(next) => onChange({ ...settings, [name]: next })}
        {...limits}
        // Somebody can have set a value outside of the usual ones.
        max={Math.max(limits.max, value)}
      />
    );
  };

  switch (rule) {
    case "follow-album-artists":
      return (
        <Switch
          label="Singles and EPs too"
          description="Not only albums"
          checked={settings.includeSingles === true}
          onChange={(includeSingles) =>
            onChange({ ...settings, includeSingles })
          }
        />
      );
    case "follow-liked-artists":
      return range(
        "minLikedSongs",
        "Liked songs, at least",
        { min: 1, max: 20 },
        (value) => formatPlural(value, "song"),
      );
    case "save-liked-albums":
      return (
        <>
          {range(
            "minLikedPercent",
            "Liked part of the album, at least",
            { min: 10, max: 100, step: 5 },
            (value) => `${value}%`,
          )}
          {range(
            "minTracks",
            "Length of the album, at least",
            { min: 2, max: 20 },
            (value) => formatPlural(value, "song"),
          )}
        </>
      );
    case "like-played-songs":
      return (
        <>
          {range(
            "minPlays",
            "Plays in the last 12 months, at least",
            { min: 3, max: 60 },
            (value) => formatPlural(value, "play"),
          )}
          {range(
            "minDays",
            "On different days, at least",
            { min: 1, max: 30 },
            (value) => formatPlural(value, "day"),
          )}
        </>
      );
    case "unfollow-forgotten":
      return range(
        "yearsWithoutPlay",
        "Time without a play, at least",
        { min: 1, max: 10 },
        (value) => formatPlural(value, "year"),
      );
    default:
      return null;
  }
}

/** The rule for duplicates has nothing to set. */
export const hasSettings = (rule: RuleId) => rule !== "remove-duplicates";
