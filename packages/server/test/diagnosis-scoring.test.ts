import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combineScores, questionnaireBoosts } from '../src/diagnosis-scoring.js';
import type { Questionnaire } from '../src/album-service.js';

test('combineScores: image base + strongest physiology driver + questionnaire boost', () => {
  const image = { 'Liver diseases': 0.8, 'Pancreatic diseases': 0.1 };
  const edges = [{ from: 'Liver diseases', to: 'Pancreatic diseases', weight: 0.5 }];
  const out = combineScores(image, edges, { 'Pancreatic diseases': 0.2 });
  // Pancreatic = 0.1 (image) + 0.8×0.5 (physiology) + 0.2 (questionnaire) = 0.7
  assert.ok(Math.abs((out['Pancreatic diseases'] ?? 0) - 0.7) < 1e-9);
  assert.equal(out['Liver diseases'], 0.8); // base unchanged (no inbound edge)
});

test('combineScores: takes the single strongest driver (max, not sum) and clamps to 1', () => {
  const image = { A: 0.9, B: 0.9 };
  const edges = [
    { from: 'A', to: 'T', weight: 0.6 },
    { from: 'B', to: 'T', weight: 0.4 },
  ];
  const out = combineScores(image, edges, { T: 0.5 });
  // physiology = max(0.9×0.6, 0.9×0.4) = 0.54; + 0.5 quest → clamp to 1
  assert.equal(out['T'], 1);
});

test('questionnaireBoosts: maps areas → conditions, scales by severity, caps at 0.5; null → empty', () => {
  const q = {
    operations: [],
    injuries: [],
    pastDiseases: [{ year: 2020, area: 'liver', severity: 'hard' }],
    chronicDiseases: [{ year: 2021, area: 'liver', severity: 'hard' }],
    complaints: [{ area: 'cardiovascular', severity: 'light' }],
  } as unknown as Questionnaire;
  const b = questionnaireBoosts(q);
  assert.equal(b['Liver diseases'], 0.5); // 0.35 + 0.35 = 0.7 → capped 0.5
  assert.equal(b['Cardiovascular system diseases'], 0.1); // light
  assert.deepEqual(questionnaireBoosts(null), {});
});
