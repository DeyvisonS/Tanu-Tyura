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
  getCachedModules,
  getCachedWords,
  getCachedActivities,
  getCachedQuestions,
} from "../src/lib/offline.ts";

test("persiste tentativas e palavras visualizadas por usuário, inclusive após reabrir o IndexedDB", async () => {
  assert.ok(globalThis.indexedDB, "O Node.js 22 deve disponibilizar IndexedDB para os testes.");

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

  // Atualizar o catálogo público não pode apagar tentativas nem progresso local.
  await replaceAllOfflineContent(
    [{ id: 700001, nome: "Módulo de teste", descricao: "", ordem: 1 }],
    [{
      id: 700001,
      modulo_id: 700001,
      termo_kambeba: "teste",
      traducao_portugues: "teste",
      audio_url: null,
    }],
    [{
      id: 700001,
      titulo: "Atividade de teste",
      descricao: "",
      nivel: "facil",
    }],
    [{
      id: 700001,
      atividade_id: 700001,
      enunciado: "Questão de teste",
      alternativas: { A: "A", B: "B", C: "C", D: "D" },
      ordem: 1,
    }],
  );

  assert.equal((await getPendingAttempts(userA)).length, 1);
  assert.deepEqual([...await getViewedWordIds(userA)].sort(), [900001, 900002]);
  assert.equal((await getCachedModules())[0].id, 700001);
  assert.equal((await getCachedWords())[0].id, 700001);
  assert.equal((await getCachedActivities())[0].id, 700001);
  assert.equal((await getCachedQuestions(700001))[0].id, 700001);
});
