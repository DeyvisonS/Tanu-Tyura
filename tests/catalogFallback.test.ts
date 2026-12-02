import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
import { loadLearningCatalogWithFallback } from "../src/lib/catalogFallback.ts";
import {
  getCachedModules,
  getCachedWords,
  replaceCachedLearningContent,
} from "../src/lib/offline.ts";

const modules = Array.from({ length: 5 }, (_, index) => ({
  id: 100001 + index,
  nome: `Módulo ${index + 1}`,
  descricao: "",
  ordem: index + 1,
}));

const words = Array.from({ length: 43 }, (_, index) => ({
  id: 110001 + index,
  modulo_id: modules[index % modules.length].id,
  termo_kambeba: `termo-${index + 1}`,
  traducao_portugues: `tradução-${index + 1}`,
  audio_url: null,
}));

const resetOfflineDatabase = () =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("tanu-tyura-offline");
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("O IndexedDB de teste permaneceu aberto."));
  });

const seedCatalog = async () => {
  const update = await replaceCachedLearningContent(modules, words);
  assert.equal(update.accepted, true);
};

const failingRefresh = async () => {
  throw new Error("Supabase indisponível");
};

test("Dicionário mantém palavras locais quando a atualização remota falha", async () => {
  await resetOfflineDatabase();
  await seedCatalog();

  const result = await loadLearningCatalogWithFallback(failingRefresh);
  const dictionaryWords = [...result.words].sort((first, second) =>
    first.termo_kambeba.localeCompare(second.termo_kambeba, "pt-BR")
    || first.id - second.id
  );

  assert.match(String(result.refreshError), /Supabase indisponível/);
  assert.deepEqual(
    dictionaryWords.map((word) => word.id).sort((first, second) => first - second),
    words.map((word) => word.id),
  );
});

test("Lista de módulos mantém módulos locais quando a atualização remota falha", async () => {
  await resetOfflineDatabase();
  await seedCatalog();

  const result = await loadLearningCatalogWithFallback(failingRefresh);

  assert.match(String(result.refreshError), /Supabase indisponível/);
  assert.deepEqual(result.modules.map((module) => module.id), modules.map((module) => module.id));
});

test("Conteúdo do módulo mantém suas palavras locais quando a atualização remota falha", async () => {
  await resetOfflineDatabase();
  await seedCatalog();

  const result = await loadLearningCatalogWithFallback(failingRefresh);
  const moduleWords = result.words.filter((word) => word.modulo_id === modules[0].id);
  const expectedIds = words
    .filter((word) => word.modulo_id === modules[0].id)
    .map((word) => word.id);

  assert.match(String(result.refreshError), /Supabase indisponível/);
  assert.deepEqual(moduleWords.map((word) => word.id), expectedIds);
});

test("Resposta remota rejeitada não substitui o cache válido", async () => {
  await resetOfflineDatabase();
  await seedCatalog();

  const result = await loadLearningCatalogWithFallback(async () =>
    replaceCachedLearningContent(modules, words.slice(0, 42))
  );

  assert.equal(result.refreshError, null);
  assert.equal(result.words.length, 43);
  assert.equal((await getCachedWords()).length, 43);
  assert.deepEqual(
    (await getCachedModules()).map((module) => module.id),
    modules.map((module) => module.id),
  );
});

test("Sem cache e com falha remota retorna estado vazio controlado", async () => {
  await resetOfflineDatabase();

  const result = await loadLearningCatalogWithFallback(failingRefresh);

  assert.match(String(result.refreshError), /Supabase indisponível/);
  assert.deepEqual(result.modules, []);
  assert.deepEqual(result.words, []);
});

test("Atualização remota válida continua substituindo o catálogo normalmente", async () => {
  await resetOfflineDatabase();
  await seedCatalog();
  const expandedWords = [
    ...words,
    {
      ...words[0],
      id: 119999,
      termo_kambeba: "termo-novo",
      traducao_portugues: "tradução-nova",
    },
  ];

  const result = await loadLearningCatalogWithFallback(async () =>
    replaceCachedLearningContent(modules, expandedWords)
  );

  assert.equal(result.refreshError, null);
  assert.equal(result.words.length, 44);
  assert.equal((await getCachedWords()).length, 44);
});
