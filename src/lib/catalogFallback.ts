import {
  getCachedModules,
  getCachedWords,
} from "./offline.ts";
import type { CachedModule, CachedWord } from "./offline.ts";

export type LearningCatalog = {
  modules: CachedModule[];
  words: CachedWord[];
};

type RefreshLearningCatalog = (
  current: LearningCatalog,
) => Promise<LearningCatalog>;

export type LearningCatalogLoadResult = LearningCatalog & {
  refreshError: unknown | null;
};

export const loadLearningCatalogWithFallback = async (
  refresh?: RefreshLearningCatalog,
): Promise<LearningCatalogLoadResult> => {
  const [modules, words] = await Promise.all([
    getCachedModules(),
    getCachedWords(),
  ]);
  const cached = { modules, words };

  if (!refresh) {
    return { ...cached, refreshError: null };
  }

  try {
    const updated = await refresh(cached);
    return { ...updated, refreshError: null };
  } catch (refreshError) {
    return { ...cached, refreshError };
  }
};
