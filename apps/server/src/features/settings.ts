import { z } from "zod";

import { FeatureSettingsModel } from "../database/Models";

/**
 * Typed settings of one feature. The schema must give a default for each
 * field, so that a new field needs no database migration:
 *
 *   export const radarSettings = defineFeatureSettings("radar", z.object({
 *     city: z.string().default("Berlin"),
 *   }));
 */
export function defineFeatureSettings<S extends z.ZodObject>(
  feature: string,
  schema: S,
) {
  const get = async (userId: string): Promise<z.infer<S>> => {
    const stored = await FeatureSettingsModel.findOne({
      owner: userId,
      feature,
    }).lean();
    const parsed = schema.safeParse(stored?.value ?? {});
    // Settings that an older version stored can be invalid now.
    return parsed.success ? parsed.data : schema.parse({});
  };

  const update = async (userId: string, changes: Partial<z.infer<S>>) => {
    const value = schema.parse({ ...(await get(userId)), ...changes });
    await FeatureSettingsModel.updateOne(
      { owner: userId, feature },
      { $set: { value } },
      { upsert: true },
    );
    return value;
  };

  return { schema, get, update };
}
