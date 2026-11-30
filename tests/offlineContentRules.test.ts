import assert from "node:assert/strict";
import test from "node:test";
import {
  hasCompleteLearningCatalog,
  summarizeOfflineContent,
} from "../src/lib/offlineContentRules.ts";

const modules = Array.from({ length: 5 }, (_, index) => ({
  id: index + 1,
  nome: `Módulo ${index + 1}`,
  descricao: "Descrição",
  ordem: index + 1,
}));

const words = Array.from({ length: 43 }, (_, index) => ({
  id: index + 1,
  modulo_id: (index % 5) + 1,
  termo_kambeba: `Termo ${index + 1}`,
  traducao_portugues: `Tradução ${index + 1}`,
  audio_url: null,
}));

const activities = [
  { id: 1, titulo: "Fácil", descricao: "Descrição", nivel: "facil" as const },
  { id: 2, titulo: "Médio", descricao: "Descrição", nivel: "medio" as const },
  { id: 3, titulo: "Avançado", descricao: "Descrição", nivel: "avancado" as const },
];

const questions = activities.flatMap((activity) =>
  Array.from({ length: 5 }, (_, index) => ({
    id: activity.id * 10 + index + 1,
    atividade_id: activity.id,
    enunciado: `Questão ${index + 1}`,
    alternativas: {
      A: "Alternativa A",
      B: "Alternativa B",
      C: "Alternativa C",
      D: "Alternativa D",
    },
    ordem: index + 1,
  })),
);

test("aceita o catálogo completo validado", () => {
  assert.equal(hasCompleteLearningCatalog(modules, words), true);
  assert.equal(summarizeOfflineContent(modules, words, activities, questions).complete, true);
});

test("rejeita palavras associadas a módulos inexistentes", () => {
  const invalidWords = words.map((word, index) =>
    index === 0 ? { ...word, modulo_id: 999 } : word,
  );
  assert.equal(
    summarizeOfflineContent(modules, invalidWords, activities, questions).complete,
    false,
  );
});

test("rejeita questões sem enunciado ou alternativa vazia", () => {
  const invalidQuestions = questions.map((question, index) =>
    index === 0
      ? { ...question, enunciado: " " }
      : index === 1
        ? { ...question, alternativas: { ...question.alternativas, D: " " } }
        : question,
  );
  assert.equal(
    summarizeOfflineContent(modules, words, activities, invalidQuestions).complete,
    false,
  );
});

test("rejeita alternativas extras além de A, B, C e D", () => {
  const invalidQuestions = questions.map((question, index) =>
    index === 0
      ? { ...question, alternativas: { ...question.alternativas, E: "Alternativa E" } }
      : question,
  );
  assert.equal(
    summarizeOfflineContent(modules, words, activities, invalidQuestions).complete,
    false,
  );
});

test("rejeita questões duplicadas ou quantidade incorreta por atividade", () => {
  const duplicateIds = questions.map((question, index) =>
    index === 1 ? { ...question, id: questions[0].id } : question,
  );
  assert.equal(
    summarizeOfflineContent(modules, words, activities, duplicateIds).complete,
    false,
  );
  assert.equal(
    summarizeOfflineContent(modules, words, activities, questions.slice(1)).complete,
    false,
  );
});

test("rejeita módulos sem palavras associadas", () => {
  const invalidWords = words.filter((word) => word.modulo_id !== 5);
  assert.equal(hasCompleteLearningCatalog(modules, invalidWords), false);
});
