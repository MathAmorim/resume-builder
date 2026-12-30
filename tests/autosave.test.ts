import test from 'node:test';
import assert from 'node:assert/strict';
import { AutosaveController, type SaveStatus } from '../src/lib/autosave';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('edições rápidas são agrupadas por debounce em uma única gravação com o estado mais recente', async () => {
  const saved: string[] = [];
  const statuses: SaveStatus[] = [];

  const controller = new AutosaveController<string>({
    debounceMs: 40,
    saveFn: async (val) => {
      saved.push(val);
    },
    onStatusChange: (s) => statuses.push(s),
  });

  controller.schedule('v1');
  controller.schedule('v2');
  controller.schedule('v3');
  controller.schedule('v4');

  await sleep(90);

  assert.deepEqual(saved, ['v4']);
  assert.equal(controller.getStatus(), 'saved');
  assert.ok(statuses.includes('saving'));
  assert.ok(statuses.includes('saved'));
});

test('gravação lenta em voo não sobrescreve alteração mais recente (serialização)', async () => {
  const persisted: string[] = [];
  let releaseFirst!: () => void;
  let calls = 0;

  const controller = new AutosaveController<string>({
    debounceMs: 10,
    saveFn: async (val) => {
      calls += 1;
      if (calls === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      persisted.push(val);
    },
  });

  controller.schedule('versao-1');
  await sleep(30); // v1 em voo

  // Edições rápidas durante v1 em voo
  controller.schedule('versao-2');
  controller.schedule('versao-3');

  releaseFirst();
  await sleep(40);

  // Primeiro grava v1, depois a mais recente (v3) — nunca fora de ordem
  assert.deepEqual(persisted, ['versao-1', 'versao-3']);
  assert.equal(controller.getStatus(), 'saved');
});

test('falha de rede expõe status error e permite retry sem perder o conteúdo local', async () => {
  let shouldFail = true;
  const persisted: string[] = [];
  let lastError: string | null = null;

  const controller = new AutosaveController<string>({
    debounceMs: 10,
    saveFn: async (val) => {
      if (shouldFail) throw new Error('Falha de conexão');
      persisted.push(val);
    },
    onStatusChange: (_s, err) => {
      lastError = err;
    },
  });

  controller.schedule('rascunho-importante');
  await sleep(40);

  assert.equal(controller.getStatus(), 'error');
  assert.equal(lastError, 'Falha de conexão');
  assert.deepEqual(persisted, []);

  shouldFail = false;
  await controller.retry();

  assert.equal(controller.getStatus(), 'saved');
  assert.deepEqual(persisted, ['rascunho-importante']);
});

test('cancelAndReset no logout cancela debounce pendente e ignora resposta em voo', async () => {
  const persisted: string[] = [];
  let aborted = false;

  const controller = new AutosaveController<string>({
    debounceMs: 50,
    saveFn: async (val, options) => {
      options?.signal?.addEventListener('abort', () => {
        aborted = true;
      });
      await sleep(30);
      if (!options?.signal?.aborted) {
        persisted.push(val);
      }
    },
  });

  // 1. Cancela debounce pendente antes de disparar
  controller.schedule('dados-usuario-A');
  controller.cancelAndReset();
  await sleep(80);
  assert.deepEqual(persisted, []);
  assert.equal(controller.getStatus(), 'idle');

  // 2. Cancela requisição já em voo
  controller.schedule('dados-usuario-A-em-voo');
  await sleep(60);
  controller.cancelAndReset();
  await sleep(50);
  assert.equal(aborted, true);
  assert.deepEqual(persisted, []);
});

test('flush() aguarda requisição em voo e drena alterações pendentes até o fim', async () => {
  const persisted: string[] = [];
  const controller = new AutosaveController<string>({
    debounceMs: 50,
    saveFn: async (val) => {
      await sleep(30);
      persisted.push(val);
    },
  });

  controller.schedule('p1');
  const firstFlush = controller.flush();
  controller.schedule('p2');
  await firstFlush;
  await controller.flush();

  assert.deepEqual(persisted, ['p1', 'p2']);
  assert.equal(controller.hasPendingWork(), false);
});
