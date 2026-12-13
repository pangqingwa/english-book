import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { InMemoryStorageDriver } from '../storage/storageDrivers';
import { createCoreApiRouter } from './coreApiServer';
import { DEMO_TEXTBOOK_EXTENSION_PACK_8B } from './coreSeedCatalog';
import { onRequest, type CloudflareEnv } from '../../../functions/api/[[path]]';

function createMockEdgeKv() {
  const store = new Map<string, string>();
  return {
    async get(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

async function callEdge(path: string, init: RequestInit = {}, env: CloudflareEnv = {}) {
  const req = new Request(`https://example.pages.dev${path}`, init);
  return onRequest({ request: req, env });
}

async function startTestServer() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createCoreApiRouter({ storage: new InMemoryStorageDriver() }));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('Core RESTful API supports architecture spec, knowledge management, dynamic import, smart push, practice-feedback loop, mistakes, and Zhongkao review plan', async () => {
  const srv = await startTestServer();
  try {
    // 1. Architecture spec
    const specResp = await fetch(`${srv.baseUrl}/api/v1/architecture/spec`);
    assert.equal(specResp.status, 200);
    const specJson = (await specResp.json()) as { ok: boolean; blueprint: { schemas: unknown[]; apiEndpoints: unknown[] } };
    assert.equal(specJson.ok, true);
    assert.ok(specJson.blueprint.schemas.length >= 8);
    assert.ok(specJson.blueprint.apiEndpoints.length >= 10);

    // 2. Knowledge points grouped by module
    const kpResp = await fetch(`${srv.baseUrl}/api/v1/knowledge-points?studentId=stu_api_01&moduleId=grammar`);
    assert.equal(kpResp.status, 200);
    const kpJson = (await kpResp.json()) as { ok: boolean; items: Array<{ moduleId: string }> };
    assert.ok(kpJson.items.length >= 3);
    assert.ok(kpJson.items.every((item) => item.moduleId === 'grammar'));

    // 3. Dynamic textbook import (zero hardcoding)
    const impResp = await fetch(`${srv.baseUrl}/api/v1/knowledge-points/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(DEMO_TEXTBOOK_EXTENSION_PACK_8B),
    });
    assert.equal(impResp.status, 201);
    const impJson = (await impResp.json()) as { ok: boolean; imported: { addedKnowledgePoints: number; exercisesCount: number } };
    assert.equal(impJson.imported.addedKnowledgePoints, 1);
    assert.equal(impJson.imported.exercisesCount, 1);

    // 4. Smart question recommendation
    const recResp = await fetch(`${srv.baseUrl}/api/v1/recommendations/next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'stu_api_01', knowledgeId: 'kp_past_continuous_when_while', limit: 2 }),
    });
    assert.equal(recResp.status, 200);
    const recJson = (await recResp.json()) as { recommendations: Array<{ exercise: { id: string } }> };
    assert.equal(recJson.recommendations[0].exercise.id, 'ext_8b_u5_ex01');

    // 5. Submit WRONG answer -> immediate feedback + automatic mistake archival
    const wrongSubmitResp = await fetch(`${srv.baseUrl}/api/v1/practice/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: 'stu_api_01',
        exerciseId: 'ext_8b_u5_ex01',
        answer: 'A',
        durationSeconds: 12,
      }),
    });
    assert.equal(wrongSubmitResp.status, 200);
    const wrongJson = (await wrongSubmitResp.json()) as {
      grade: { isCorrect: boolean };
      mistakeAction: string;
      mistakeSummary: { activeCount: number };
    };
    assert.equal(wrongJson.grade.isCorrect, false);
    assert.equal(wrongJson.mistakeAction, 'archived');
    assert.equal(wrongJson.mistakeSummary.activeCount, 1);

    // 6. Submit CORRECT retry -> automatic mistake remediation
    const rightSubmitResp = await fetch(`${srv.baseUrl}/api/v1/practice/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: 'stu_api_01',
        exerciseId: 'ext_8b_u5_ex01',
        answer: 'C',
        durationSeconds: 10,
      }),
    });
    assert.equal(rightSubmitResp.status, 200);
    const rightJson = (await rightSubmitResp.json()) as {
      grade: { isCorrect: boolean };
      mistakeAction: string;
      mistakeSummary: { activeCount: number; masteredCount: number };
    };
    assert.equal(rightJson.grade.isCorrect, true);
    assert.equal(rightJson.mistakeAction, 'mastered_on_retry');
    assert.equal(rightJson.mistakeSummary.activeCount, 0);
    assert.equal(rightJson.mistakeSummary.masteredCount, 1);

    // 7. Update unit completion status
    const unitResp = await fetch(`${srv.baseUrl}/api/v1/students/stu_api_01/units/u_8b_05/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed', completionPct: 100 }),
    });
    assert.equal(unitResp.status, 200);
    const unitJson = (await unitResp.json()) as {
      dashboard: { unitStatuses: Array<{ unitId: string; status: string }> };
    };
    const u8b = unitJson.dashboard.unitStatuses.find((u) => u.unitId === 'u_8b_05');
    assert.equal(u8b?.status, 'completed');

    // 8. Zhongkao review plan generation
    const planResp = await fetch(`${srv.baseUrl}/api/v1/zhongkao/review-plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'stu_api_01', daysUntilExam: 30, dailyGoalMinutes: 40 }),
    });
    assert.equal(planResp.status, 200);
    const planJson = (await planResp.json()) as {
      plan: { stage: { id: string }; sevenDaySchedule: unknown[] };
    };
    assert.equal(planJson.plan.stage.id, 'round3_sprint');
    assert.equal(planJson.plan.sevenDaySchedule.length, 7);

    // 9. Input validation rejects malformed IDs / empty answers
    const badIdResp = await fetch(`${srv.baseUrl}/api/v1/students/..%2Fetc/progress`);
    assert.equal(badIdResp.status, 400);

    const emptyAnsResp = await fetch(`${srv.baseUrl}/api/v1/practice/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'stu_api_01', exerciseId: 'core_ex_gram_01', answer: '' }),
    });
    assert.equal(emptyAnsResp.status, 400);
  } finally {
    await srv.close();
  }
});

test('Cloudflare Pages Function handler routes all /api/v1/* endpoints and persists via CORE_KV', async () => {
  const sharedKv = createMockEdgeKv();
  const envA: CloudflareEnv = { CORE_KV: sharedKv };
  const envB: CloudflareEnv = { CORE_KV: sharedKv };

  // 0. Health check reports coreApiV1 and kvBound
  const healthResp = await callEdge('/api/health', { method: 'GET' }, envA);
  assert.equal(healthResp.status, 200);
  const healthJson = (await healthResp.json()) as { ok: boolean; coreApiV1: boolean; kvBound: boolean };
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.coreApiV1, true);
  assert.equal(healthJson.kvBound, true);

  // 1. Architecture spec (GET)
  const specResp = await callEdge('/api/v1/architecture/spec', { method: 'GET' }, envA);
  assert.equal(specResp.status, 200);
  const specJson = (await specResp.json()) as { ok: boolean; blueprint: { apiEndpoints: unknown[] } };
  assert.equal(specJson.ok, true);
  assert.ok(specJson.blueprint.apiEndpoints.length >= 10);

  // 2. Dynamic textbook import (POST)
  const impResp = await callEdge(
    '/api/v1/knowledge-points/import',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(DEMO_TEXTBOOK_EXTENSION_PACK_8B),
    },
    envA,
  );
  assert.equal(impResp.status, 201);
  const impJson = (await impResp.json()) as { ok: boolean; imported: { addedKnowledgePoints: number; exercisesCount: number } };
  assert.equal(impJson.ok, true);
  assert.equal(impJson.imported.addedKnowledgePoints, 1);
  assert.equal(impJson.imported.exercisesCount, 1);

  // 3. Verify fresh isolate (envB sharing CORE_KV) reads imported knowledge point
  const kpResp = await callEdge('/api/v1/knowledge-points?studentId=stu_edge_01&moduleId=grammar', { method: 'GET' }, envB);
  assert.equal(kpResp.status, 200);
  const kpJson = (await kpResp.json()) as { ok: boolean; items: Array<{ knowledgeId: string }> };
  assert.ok(kpJson.items.some((item) => item.knowledgeId === 'kp_past_continuous_when_while'));

  // 4. Smart question recommendation
  const recResp = await callEdge(
    '/api/v1/recommendations/next',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'stu_edge_01', knowledgeId: 'kp_past_continuous_when_while', limit: 2 }),
    },
    envB,
  );
  assert.equal(recResp.status, 200);
  const recJson = (await recResp.json()) as { recommendations: Array<{ exercise: { id: string } }> };
  assert.equal(recJson.recommendations[0].exercise.id, 'ext_8b_u5_ex01');

  // 5. Submit WRONG then RIGHT answers -> mistake archive & remediation across KV
  const wrongResp = await callEdge(
    '/api/v1/practice/submit',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: 'stu_edge_01',
        exerciseId: 'ext_8b_u5_ex01',
        answer: 'A',
        durationSeconds: 11,
      }),
    },
    envB,
  );
  assert.equal(wrongResp.status, 200);
  const wrongJson = (await wrongResp.json()) as { grade: { isCorrect: boolean }; mistakeAction: string };
  assert.equal(wrongJson.grade.isCorrect, false);
  assert.equal(wrongJson.mistakeAction, 'archived');

  const rightResp = await callEdge(
    '/api/v1/practice/submit',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: 'stu_edge_01',
        exerciseId: 'ext_8b_u5_ex01',
        answer: 'C',
        durationSeconds: 9,
      }),
    },
    envB,
  );
  assert.equal(rightResp.status, 200);
  const rightJson = (await rightResp.json()) as { grade: { isCorrect: boolean }; mistakeAction: string };
  assert.equal(rightJson.grade.isCorrect, true);
  assert.equal(rightJson.mistakeAction, 'mastered_on_retry');

  // 6. PATCH unit completion status
  const unitResp = await callEdge(
    '/api/v1/students/stu_edge_01/units/u_8b_05/status',
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed', completionPct: 100 }),
    },
    envB,
  );
  assert.equal(unitResp.status, 200);
  const unitJson = (await unitResp.json()) as { dashboard: { unitStatuses: Array<{ unitId: string; status: string }> } };
  assert.equal(unitJson.dashboard.unitStatuses.find((u) => u.unitId === 'u_8b_05')?.status, 'completed');

  // 7. POST Zhongkao review plan
  const planResp = await callEdge(
    '/api/v1/zhongkao/review-plan',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: 'stu_edge_01', daysUntilExam: 30, dailyGoalMinutes: 40 }),
    },
    envB,
  );
  assert.equal(planResp.status, 200);
  const planJson = (await planResp.json()) as { plan: { stage: { id: string } } };
  assert.equal(planJson.plan.stage.id, 'round3_sprint');

  // 8. Unknown /api/v1/* route returns structured 404 JSON
  const unknownResp = await callEdge('/api/v1/does-not-exist', { method: 'GET' }, envB);
  assert.equal(unknownResp.status, 404);
  const unknownJson = (await unknownResp.json()) as { ok: boolean; error: string };
  assert.equal(unknownJson.ok, false);
  assert.equal(unknownJson.error, 'Unknown API route: /api/v1/does-not-exist');

  // 9. Speaking health, TTS validation, and Roleplay SSE stream validation on edge handler
  const liveHealthResp = await callEdge('/api/speaking/live-health', { method: 'GET' }, envB);
  assert.equal(liveHealthResp.status, 200);
  const liveHealthJson = (await liveHealthResp.json()) as { ok: boolean; liveWsSupported: boolean };
  assert.equal(liveHealthJson.ok, true);
  assert.equal(liveHealthJson.liveWsSupported, false);

  const ttsBadResp = await callEdge(
    '/api/speaking/tts',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '' }) },
    envB,
  );
  assert.equal(ttsBadResp.status, 400);

  const streamEmptyResp = await callEdge(
    '/api/speaking/roleplay/stream',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userText: '' }) },
    envB,
  );
  assert.equal(streamEmptyResp.status, 200);
  assert.ok(streamEmptyResp.headers.get('Content-Type')?.includes('text/event-stream'));
  const sseBody = await streamEmptyResp.text();
  assert.ok(sseBody.includes('event: error'));
});
