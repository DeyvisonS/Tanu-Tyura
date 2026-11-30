import type { CachedActivity, CachedModule, CachedQuestion, CachedWord } from "./offline";

export const EXPECTED_ACTIVE_MODULES = 5;
export const EXPECTED_ACTIVE_WORDS = 43;
export const EXPECTED_ACTIVITY_LEVELS = ["facil", "medio", "avancado"] as const;

export type OfflineContentSummary = {
  modules: number;
  words: number;
  activities: number;
  questions: number;
  questionsPerActivity: number[];
  complete: boolean;
};

const hasUniqueIds = (items: Array<{ id: number }>) =>
  new Set(items.map((item) => item.id)).size === items.length;

export const hasCompleteLearningCatalog = (
  modules: CachedModule[],
  words: CachedWord[],
) => {
  const moduleIds = new Set(modules.map((module) => module.id));
  return modules.length === EXPECTED_ACTIVE_MODULES
    && hasUniqueIds(modules)
    && words.length === EXPECTED_ACTIVE_WORDS
    && hasUniqueIds(words)
    && words.every((word) => moduleIds.has(word.modulo_id))
    && modules.every((module) => words.some((word) => word.modulo_id === module.id));
};

const hasFourOptions = (question: CachedQuestion) => {
  const options = question.alternativas;
  return options !== null
    && typeof options === "object"
    && Object.keys(options).length === 4
    && ["A", "B", "C", "D"].every(
      (option) => typeof options[option as keyof CachedQuestion["alternativas"]] === "string"
        && options[option as keyof CachedQuestion["alternativas"]].trim().length > 0,
    )
    && typeof question.enunciado === "string"
    && question.enunciado.trim().length > 0;
};

export const summarizeOfflineContent = (
  modules: CachedModule[],
  words: CachedWord[],
  activities: CachedActivity[],
  questions: CachedQuestion[],
): OfflineContentSummary => {
  const moduleIds = new Set(modules.map((module) => module.id));
  const activityIds = new Set(activities.map((activity) => activity.id));
  const wordsPerModule = modules.map(
    (module) => words.filter((word) => word.modulo_id === module.id).length,
  );
  const questionsPerActivity = activities.map(
    (activity) => questions.filter((question) => question.atividade_id === activity.id).length,
  );
  const hasExpectedLevels = EXPECTED_ACTIVITY_LEVELS.every(
    (level) => activities.filter((activity) => activity.nivel === level).length === 1,
  );

  return {
    modules: modules.length,
    words: words.length,
    activities: activities.length,
    questions: questions.length,
    questionsPerActivity,
    complete: modules.length === EXPECTED_ACTIVE_MODULES
      && hasUniqueIds(modules)
      && words.length === EXPECTED_ACTIVE_WORDS
      && hasUniqueIds(words)
      && words.every((word) => moduleIds.has(word.modulo_id))
      && wordsPerModule.every((count) => count > 0)
      && activities.length === EXPECTED_ACTIVITY_LEVELS.length
      && hasUniqueIds(activities)
      && hasExpectedLevels
      && questions.length === 15
      && hasUniqueIds(questions)
      && questions.every((question) => activityIds.has(question.atividade_id) && hasFourOptions(question))
      && questionsPerActivity.every((count) => count === 5),
  };
};
