import type { Model } from 'mongoose';

/** Create declared indexes without dropping indexes that production already has. */
export async function createStartupIndexes(models: readonly Model<any>[]) {
  await Promise.all(models.map((model) => model.createIndexes()));
}
