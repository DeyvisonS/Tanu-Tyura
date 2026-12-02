import { supabase } from "./supabase";
import {
  replaceAllOfflineContent,
  getCachedActivities,
  getCachedModules,
  getCachedQuestions,
  getCachedWords,
} from "./offline";
import type { CachedActivity, CachedModule, CachedQuestion, CachedWord } from "./offline";
import {
  fetchAllCountedRows,
  hasCompleteLearningCatalog,
  summarizeOfflineContent,
} from "./offlineContentRules";
import type { LearningCatalogSnapshot } from "./offlineContentRules";

export type { OfflineContentSummary } from "./offlineContentRules";

const fetchActiveLearningCatalog = async () => {
  const [modules, words] = await Promise.all([
    fetchAllCountedRows<CachedModule>("módulos", async (from, to) => {
      const response = await supabase
        .from("modulos")
        .select("id, nome, descricao, ordem", { count: "exact" })
        .eq("ativo", true)
        .order("ordem", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
      return {
        data: response.data as CachedModule[] | null,
        count: response.count,
        error: response.error,
      };
    }),
    fetchAllCountedRows<CachedWord>("palavras", async (from, to) => {
      const response = await supabase
        .from("palavras")
        .select("id, modulo_id, termo_kambeba, traducao_portugues, audio_url", { count: "exact" })
        .eq("ativo", true)
        .order("id", { ascending: true })
        .range(from, to);
      return {
        data: response.data as CachedWord[] | null,
        count: response.count,
        error: response.error,
      };
    }),
  ]);

  return { modules, words };
};

export const fetchValidatedLearningCatalog = async (
  previous: LearningCatalogSnapshot,
) => {
  const candidate = await fetchActiveLearningCatalog();
  if (!hasCompleteLearningCatalog(candidate.modules, candidate.words, previous)) {
    throw new Error("O servidor retornou um catálogo de aprendizagem incompleto ou regressivo.");
  }
  return candidate;
};

export const inspectOfflineContent = async () => {
  const [modules, words, activities] = await Promise.all([
    getCachedModules(),
    getCachedWords(),
    getCachedActivities(),
  ]);
  const questionSets = await Promise.all(
    activities.map((activity) => getCachedQuestions(activity.id)),
  );
  return summarizeOfflineContent(modules, words, activities, questionSets.flat());
};

export const preloadOfflineContent = async () => {
  const [previousModules, previousWords] = await Promise.all([
    getCachedModules(),
    getCachedWords(),
  ]);
  const previous = { modules: previousModules, words: previousWords };

  const [{ modules, words }, activities, questions] = await Promise.all([
    fetchActiveLearningCatalog(),
    fetchAllCountedRows<CachedActivity>("atividades", async (from, to) => {
      const response = await supabase
        .from("atividades")
        .select("id, titulo, descricao, nivel", { count: "exact" })
        .eq("ativo", true)
        .order("id", { ascending: true })
        .range(from, to);
      return {
        data: response.data as CachedActivity[] | null,
        count: response.count,
        error: response.error,
      };
    }),
    fetchAllCountedRows<CachedQuestion>("questões", async (from, to) => {
      const response = await supabase
        .from("questoes")
        .select("id, atividade_id, enunciado, alternativas, ordem", { count: "exact" })
        .eq("ativo", true)
        .order("atividade_id", { ascending: true })
        .order("ordem", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
      return {
        data: response.data as CachedQuestion[] | null,
        count: response.count,
        error: response.error,
      };
    }),
  ]);
  const summary = summarizeOfflineContent(modules, words, activities, questions, previous);

  if (!summary.complete) {
    console.error("[Tanu-Tyura] Pré-carregamento público incompleto; cache anterior preservado", summary);
    throw new Error("O servidor retornou um conjunto incompleto de conteúdos públicos.");
  }

  const update = await replaceAllOfflineContent(modules, words, activities, questions);
  if (!update.accepted) {
    throw new Error("O catálogo local foi expandido durante o carregamento; conteúdo anterior preservado.");
  }
  return summary;
};
