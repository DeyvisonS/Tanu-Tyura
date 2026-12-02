import type { CachedActivity, CachedModule, CachedQuestion, CachedWord } from "./offline";

export const MIN_ACTIVE_MODULES = 5;
export const MIN_ACTIVE_WORDS = 43;
export const EXPECTED_ACTIVITY_LEVELS = ["facil", "medio", "avancado"] as const;

export type LearningCatalogSnapshot = {
  modules: CachedModule[];
  words: CachedWord[];
};

export type OfflineContentSummary = {
  modules: number;
  words: number;
  activities: number;
  questions: number;
  questionsPerActivity: number[];
  complete: boolean;
};

export type CountedPage<T> = {
  data: T[] | null;
  count: number | null;
  error: { message?: string } | null;
};

const CATALOG_PAGE_SIZE = 1000;

export const fetchAllCountedRows = async <T,>(
  resource: string,
  fetchPage: (from: number, to: number) => Promise<CountedPage<T>>,
) => {
  const records: T[] = [];
  let expectedCount: number | null = null;

  while (expectedCount === null || records.length < expectedCount) {
    const from = records.length;
    const response = await fetchPage(from, from + CATALOG_PAGE_SIZE - 1);

    if (response.error) {
      throw new Error(`Não foi possível atualizar ${resource}: ${response.error.message ?? "erro desconhecido"}.`);
    }
    if (response.count === null || !Number.isSafeInteger(response.count) || response.count < 0) {
      throw new Error(`A contagem de ${resource} não está disponível ou é inválida.`);
    }
    if (expectedCount !== null && response.count !== expectedCount) {
      throw new Error(`A contagem de ${resource} mudou durante o carregamento.`);
    }

    expectedCount = response.count;
    const page = response.data ?? [];
    if (records.length + page.length > expectedCount) {
      throw new Error(`A resposta de ${resource} contém mais registros do que a contagem informada.`);
    }

    records.push(...page);

    if (records.length < expectedCount && page.length === 0) {
      throw new Error(`A resposta de ${resource} foi interrompida antes de carregar todos os registros.`);
    }
  }

  if (records.length !== expectedCount) {
    throw new Error(`A quantidade carregada de ${resource} não corresponde à contagem informada.`);
  }

  return records;
};

const hasUniqueIds = (items: Array<{ id: number }>) =>
  new Set(items.map((item) => item.id)).size === items.length;

const containsAllIds = (
  candidate: Array<{ id: number }>,
  previous: Array<{ id: number }>,
) => {
  const candidateIds = new Set(candidate.map((item) => item.id));
  return previous.every((item) => candidateIds.has(item.id));
};

const preservesWordModuleRelationships = (
  candidate: CachedWord[],
  previous: CachedWord[],
) => {
  const candidateById = new Map(candidate.map((word) => [word.id, word]));
  return previous.every(
    (word) => candidateById.get(word.id)?.modulo_id === word.modulo_id,
  );
};

export const hasCompleteLearningCatalog = (
  modules: CachedModule[],
  words: CachedWord[],
  previous?: LearningCatalogSnapshot,
) => {
  const moduleIds = new Set(modules.map((module) => module.id));
  return modules.length >= MIN_ACTIVE_MODULES
    && hasUniqueIds(modules)
    && words.length >= MIN_ACTIVE_WORDS
    && hasUniqueIds(words)
    && words.every((word) => moduleIds.has(word.modulo_id))
    && modules.every((module) => words.some((word) => word.modulo_id === module.id))
    && (!previous
      || (
        modules.length >= previous.modules.length
        && words.length >= previous.words.length
        && containsAllIds(modules, previous.modules)
        && containsAllIds(words, previous.words)
        && preservesWordModuleRelationships(words, previous.words)
      ));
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
  previous?: LearningCatalogSnapshot,
): OfflineContentSummary => {
  const activityIds = new Set(activities.map((activity) => activity.id));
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
    complete: hasCompleteLearningCatalog(modules, words, previous)
      && activities.length === EXPECTED_ACTIVITY_LEVELS.length
      && hasUniqueIds(activities)
      && hasExpectedLevels
      && questions.length === 15
      && hasUniqueIds(questions)
      && questions.every((question) => activityIds.has(question.atividade_id) && hasFourOptions(question))
      && questionsPerActivity.every((count) => count === 5),
  };
};
