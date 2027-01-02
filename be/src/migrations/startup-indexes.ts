import type { Model } from 'mongoose';

/** Create declared indexes without dropping indexes that production already has. */
export async function createStartupIndexes(models: readonly Model<any>[]) {
  await Promise.all(models.map(async (model) => {
    try { await model.createIndexes(); }
    catch (error) { console.error(`[startup-indexes] createIndexes failed for ${model.collection.name}; continuing startup`, error); }
  }));
}
