import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  getPendingAttempts,
  savePendingAttempt,
  markAttemptSynced,
  keepAttemptPending,
  saveWordView,
  getPendingWordViews,
  getViewedWordIds,
  markWordViewsSynced,
  replaceAllOfflineContent,
  replaceCachedLearningContent,
  cacheModules,
  cacheWords,
  getCachedModules,
  getCachedWords,
  getCachedActivities,
  getCachedQuestions,
} from "../src/lib/offline.ts";
import { summarizeOfflineContent } from "../src/lib/offlineContentRules.ts";

const resetOfflineDatabase = () =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("tanu-tyura-offline");
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("O IndexedDB de teste permaneceu aberto."));
  });

test("persiste tentativas e palavras visualizadas por usuário, inclusive após reabrir o IndexedDB", async () => {
  await resetOfflineDatabase();
  const userA = randomUUID();
  const userB = randomUUID();
  const attemptId = randomUUID();

  const attempt = {
    tentativa_uuid: attemptId,
    usuario_id: userA,
    atividade_id: 1,
    atividade_titulo: "Atividade de teste",
    nivel: "facil" as const,
    respostas: [
      { questao_id: 1, resposta: "A" as const },
      { questao_id: 2, resposta: "B" as const },
      { questao_id: 3, resposta: "C" as const },
      { questao_id: 4, resposta: "D" as const },
      { questao_id: 5, resposta: "A" as const },
    ],
    status: "pending" as const,
    criado_em: new Date().toISOString(),
  };

  // A tentativa deve permanecer pendente e isolada por usuário.
  await savePendingAttempt(attempt);
  assert.deepEqual(await getPendingAttempts(userA), [attempt]);
  assert.deepEqual(await getPendingAttempts(userB), []);

  // Regravar o mesmo UUID não deve duplicar nem substituir a tentativa original.
  const duplicate = await savePendingAttempt({
    ...attempt,
    atividade_titulo: "Título alterado",
  });
  assert.equal(duplicate.atividade_titulo, attempt.atividade_titulo);
  assert.equal((await getPendingAttempts(userA)).length, 1);

  // A tentativa deve poder ser marcada como sincronizada e voltar a pendente em caso de falha.
  await markAttemptSynced(attempt, { acertos: 4, total_questoes: 5 });
  assert.deepEqual(await getPendingAttempts(userA), []);

  await keepAttemptPending(attempt, "Servidor indisponível");
  const recoveredAttempts = await getPendingAttempts(userA);
  assert.equal(recoveredAttempts.length, 1);
  assert.equal(recoveredAttempts[0].ultimo_erro, "Servidor indisponível");

  // Palavras visualizadas também devem ser isoladas por usuário e recuperáveis.
  const firstView = await saveWordView(userA, 900001);
  await saveWordView(userA, 900002);
  await saveWordView(userB, 900001);
  assert.equal(firstView.status, "pending");
  assert.deepEqual(
    (await getPendingWordViews(userA)).map((item) => item.palavra_id),
    [900001, 900002],
  );
  assert.deepEqual([...await getViewedWordIds(userB)], [900001]);

  const pendingViews = await getPendingWordViews(userA);
  await markWordViewsSynced(pendingViews);
  assert.deepEqual(await getPendingWordViews(userA), []);
  assert.deepEqual([...await getViewedWordIds(userA)].sort(), [900001, 900002]);

  // Uma validação rejeitada não pode substituir o catálogo anterior.
  const catalogModules = Array.from({ length: 5 }, (_, index) => ({
    id: 700001 + index,
    nome: `Módulo ${index + 1}`,
    descricao: "",
    ordem: index + 1,
  }));
  const catalogWords = Array.from({ length: 43 }, (_, index) => ({
    id: 710001 + index,
    modulo_id: catalogModules[index % catalogModules.length].id,
    termo_kambeba: `termo-${index + 1}`,
    traducao_portugues: `tradução-${index + 1}`,
    audio_url: null,
  }));
  const catalogActivities = [
    { id: 720001, titulo: "Fácil", descricao: "", nivel: "facil" as const },
    { id: 720002, titulo: "Médio", descricao: "", nivel: "medio" as const },
    { id: 720003, titulo: "Avançado", descricao: "", nivel: "avancado" as const },
  ];
  const catalogQuestions = catalogActivities.flatMap((activity, activityIndex) =>
    Array.from({ length: 5 }, (_, questionIndex) => ({
      id: 730001 + activityIndex * 5 + questionIndex,
      atividade_id: activity.id,
      enunciado: `Questão ${questionIndex + 1}`,
      alternativas: { A: "A", B: "B", C: "C", D: "D" },
      ordem: questionIndex + 1,
    })),
  );
  const initialUpdate = await replaceAllOfflineContent(
    catalogModules,
    catalogWords,
    catalogActivities,
    catalogQuestions,
  );
  assert.equal(initialUpdate.accepted, true);

  const truncatedWords = catalogWords.slice(0, 42);
  const rejected = await replaceAllOfflineContent(
    catalogModules,
    truncatedWords,
    catalogActivities,
    catalogQuestions,
  );
  assert.equal(rejected.accepted, false);
  assert.deepEqual(
    (await getCachedModules()).map((module) => module.id),
    catalogModules.map((module) => module.id),
  );
  assert.deepEqual(
    (await getCachedWords()).map((word) => word.id),
    catalogWords.map((word) => word.id),
  );

  // Uma expansão válida substitui o catálogo sem apagar tentativas ou wordViews.
  const expandedWords = [
    ...catalogWords,
    {
      id: 719999,
      modulo_id: catalogModules[0].id,
      termo_kambeba: "termo-novo",
      traducao_portugues: "tradução-nova",
      audio_url: null,
    },
  ];
  const accepted = summarizeOfflineContent(
    catalogModules,
    expandedWords,
    catalogActivities,
    catalogQuestions,
    { modules: catalogModules, words: catalogWords },
  );
  assert.equal(accepted.complete, true);
  const expanded = await replaceAllOfflineContent(
    catalogModules,
    expandedWords,
    catalogActivities,
    catalogQuestions,
  );
  assert.equal(expanded.accepted, true);

  assert.equal((await getPendingAttempts(userA)).length, 1);
  assert.deepEqual([...await getViewedWordIds(userA)].sort(), [900001, 900002]);
  assert.equal((await getCachedModules()).length, 5);
  assert.equal((await getCachedWords()).length, 44);
  assert.equal((await getCachedActivities()).length, 3);
  assert.equal((await getCachedQuestions(catalogActivities[0].id)).length, 5);
});

test("serializa atualizações concorrentes e impede que um candidato antigo remova uma expansão", async () => {
  await resetOfflineDatabase();
  const baseModules = Array.from({ length: 5 }, (_, index) => ({
    id: 800001 + index,
    nome: `Módulo concorrente ${index + 1}`,
    descricao: "",
    ordem: index + 1,
  }));
  const baseWords = Array.from({ length: 43 }, (_, index) => ({
    id: 810001 + index,
    modulo_id: baseModules[index % baseModules.length].id,
    termo_kambeba: `concorrente-${index + 1}`,
    traducao_portugues: `tradução-${index + 1}`,
    audio_url: null,
  }));
  assert.equal((await replaceCachedLearningContent(baseModules, baseWords)).accepted, true);

  const firstExpansion = [
    ...baseWords,
    { ...baseWords[0], id: 819998, termo_kambeba: "expansão-home" },
  ];
  const secondExpansion = [
    ...firstExpansion,
    { ...baseWords[1], id: 819999, termo_kambeba: "expansão-preload" },
  ];

  const homeUpdate = replaceCachedLearningContent(baseModules, firstExpansion);
  const stalePreloadUpdate = replaceCachedLearningContent(baseModules, baseWords);
  const [homeResult, staleResult] = await Promise.all([homeUpdate, stalePreloadUpdate]);
  assert.equal(homeResult.accepted, true);
  assert.equal(staleResult.accepted, false);
  assert.equal((await getCachedWords()).length, 44);

  await resetOfflineDatabase();
  assert.equal((await replaceCachedLearningContent(baseModules, baseWords)).accepted, true);
  const firstConcurrentExpansion = replaceCachedLearningContent(baseModules, firstExpansion);
  const secondConcurrentExpansion = replaceCachedLearningContent(baseModules, secondExpansion);
  const [firstResult, secondResult] = await Promise.all([
    firstConcurrentExpansion,
    secondConcurrentExpansion,
  ]);
  assert.equal(firstResult.accepted, true);
  assert.equal(secondResult.accepted, true);
  assert.equal((await getCachedWords()).length, 45);
});

test("todos os escritores de módulos e palavras aplicam a política transacional", async () => {
  await resetOfflineDatabase();
  const modules = Array.from({ length: 5 }, (_, index) => ({
    id: 900001 + index,
    nome: `Módulo protegido ${index + 1}`,
    descricao: "",
    ordem: index + 1,
  }));
  const words = Array.from({ length: 43 }, (_, index) => ({
    id: 910001 + index,
    modulo_id: modules[index % modules.length].id,
    termo_kambeba: `protegido-${index + 1}`,
    traducao_portugues: `tradução-${index + 1}`,
    audio_url: null,
  }));
  assert.equal((await replaceCachedLearningContent(modules, words)).accepted, true);

  const transferred = { ...words[0], modulo_id: modules[1].id };
  assert.equal((await cacheWords([transferred])).accepted, false);
  assert.equal(
    (await getCachedWords()).find((word) => word.id === transferred.id)?.modulo_id,
    words[0].modulo_id,
  );

  const newWord = { ...words[0], id: 919999, termo_kambeba: "palavra nova" };
  assert.equal((await cacheWords([newWord])).accepted, true);

  const newModule = {
    id: 909999,
    nome: "Módulo novo",
    descricao: "",
    ordem: 6,
  };
  assert.equal((await cacheModules([newModule])).accepted, false);
  assert.equal((await getCachedModules()).some((module) => module.id === newModule.id), false);

  const expandedModules = [...modules, newModule];
  const expandedWords = [
    ...words,
    newWord,
    { ...words[0], id: 919998, modulo_id: newModule.id, termo_kambeba: "palavra do módulo novo" },
  ];
  assert.equal(
    (await replaceCachedLearningContent(expandedModules, expandedWords)).accepted,
    true,
  );
  assert.equal((await getCachedModules()).length, 6);
  assert.equal((await getCachedWords()).length, 45);
});
