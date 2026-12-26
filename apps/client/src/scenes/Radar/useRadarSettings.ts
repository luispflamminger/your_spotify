import { useEffect, useRef } from "react";

import { radarApi, RadarSettings } from "../../services/apis/radar";
import { useQuery } from "../../ui";
import { useMessage } from "./useMessage";

const SAVE_DELAY_MS = 400;

/**
 * The settings of Radar. A change shows at once and is saved a moment later,
 * so that moving a slider does not send a request for each step.
 */
export function useRadarSettings() {
  const query = useQuery("radar-settings", radarApi.settings);
  const { setData, refetch } = query;
  const unsaved = useRef<Partial<RadarSettings>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showMessage = useMessage();

  const save = async () => {
    clearTimeout(timer.current);
    const changes = unsaved.current;
    if (Object.keys(changes).length === 0) {
      return;
    }
    unsaved.current = {};
    try {
      await radarApi.changeSettings(changes);
    } catch {
      showMessage("error", "Could not save the setting");
      await refetch();
    }
  };

  // Save what is left when the user goes to another page.
  const latestSave = useRef(save);
  useEffect(() => {
    latestSave.current = save;
  });
  useEffect(() => () => void latestSave.current(), []);

  const change = (changes: Partial<RadarSettings>) => {
    setData((page) => ({
      ...page,
      settings: { ...page.settings, ...changes },
    }));
    unsaved.current = { ...unsaved.current, ...changes };
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY_MS);
  };

  return { ...query, change };
}
