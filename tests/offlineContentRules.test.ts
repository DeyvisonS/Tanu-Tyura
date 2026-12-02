import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchAllCountedRows,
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

test("aceita novas palavras em módulos existentes", () => {
  const expandedWords = [
    ...words,
    {
      id: 44,
      modulo_id: modules[0].id,
      termo_kambeba: "Novo termo",
      traducao_portugues: "Nova tradução",
      audio_url: null,
    },
  ];
  assert.equal(hasCompleteLearningCatalog(modules, expandedWords, { modules, words }), true);
  assert.equal(
    summarizeOfflineContent(modules, expandedWords, activities, questions, { modules, words }).complete,
    true,
  );
});

test("aceita novo módulo quando ele possui palavras", () => {
  const expandedModules = [
    ...modules,
    { id: 6, nome: "Módulo 6", descricao: "Descrição", ordem: 6 },
  ];
  const expandedWords = [
    ...words,
    {
      id: 44,
      modulo_id: 6,
      termo_kambeba: "Termo do módulo 6",
      traducao_portugues: "Tradução",
      audio_url: null,
    },
  ];
  assert.equal(
    hasCompleteLearningCatalog(expandedModules, expandedWords, { modules, words }),
    true,
  );
});

test("rejeita catálogos abaixo do mínimo validado", () => {
  assert.equal(hasCompleteLearningCatalog(modules, words.slice(0, 42)), false);
  assert.equal(hasCompleteLearningCatalog(modules.slice(0, 4), words), false);
});

test("rejeita remoção de IDs anteriormente aceitos", () => {
  const withoutPreviousWord = words.filter((word) => word.id !== words[0].id);
  const replacementWord = {
    ...words[0],
    id: 999,
  };
  assert.equal(
    hasCompleteLearningCatalog(
      modules,
      [...withoutPreviousWord, replacementWord],
      { modules, words },
    ),
    false,
  );

  const withoutPreviousModule = modules.filter((module) => module.id !== modules[0].id);
  const replacementModule = {
    ...modules[0],
    id: 999,
  };
  const remappedWords = words.map((word) =>
    word.modulo_id === modules[0].id ? { ...word, modulo_id: replacementModule.id } : word,
  );
  assert.equal(
    hasCompleteLearningCatalog(
      [...withoutPreviousModule, replacementModule],
      remappedWords,
      { modules, words },
    ),
    false,
  );
});

test("preserva o vínculo histórico entre palavra e módulo", () => {
  const transferredWords = words.map((word, index) =>
    index === 0 ? { ...word, modulo_id: modules[1].id } : word
  );
  assert.equal(
    hasCompleteLearningCatalog(modules, transferredWords, { modules, words }),
    false,
  );
  assert.equal(
    hasCompleteLearningCatalog(modules, [...words], { modules, words }),
    true,
  );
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

test("carrega respostas paginadas somente quando a contagem é íntegra", async () => {
  const pages = [
    [{ id: 1 }, { id: 2 }],
    [{ id: 3 }],
  ];
  const result = await fetchAllCountedRows("itens", async (from) => ({
    data: pages[from === 0 ? 0 : 1],
    count: 3,
    error: null,
  }));
  assert.deepEqual(result, [{ id: 1 }, { id: 2 }, { id: 3 }]);
});

test("rejeita contagem nula, incompatível ou resposta parcial", async () => {
  await assert.rejects(
    fetchAllCountedRows("itens", async () => ({
      data: [],
      count: null,
      error: null,
    })),
    /contagem.*não está disponível/i,
  );

  await assert.rejects(
    fetchAllCountedRows("itens", async () => ({
      data: [{ id: 1 }, { id: 2 }],
      count: 1,
      error: null,
    })),
    /mais registros/i,
  );

  let requests = 0;
  await assert.rejects(
    fetchAllCountedRows("itens", async () => ({
      data: requests++ === 0 ? [{ id: 1 }, { id: 2 }] : [],
      count: 3,
      error: null,
    })),
    /interrompida/i,
  );
});
