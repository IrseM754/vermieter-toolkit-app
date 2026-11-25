import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BETRKV_CATEGORIES,
  RULE_IDS,
  RULE_STATUS,
  unverifiedRules,
  usesUnverifiedRule,
  type RuleId,
  type RuleStatus,
} from './constants';

const legalRulesDoc = readFileSync(resolve(__dirname, '../../../docs/LEGAL_RULES.md'), 'utf8');

function statusesFromDoc(doc: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of doc.matchAll(/^### (LR-\d+) — .*\[(VERIFY|OK)\]\s*$/gm)) {
    map.set(match[1] ?? '', match[2] ?? '');
  }
  return map;
}

describe('RULE_STATUS mirrors docs/LEGAL_RULES.md', () => {
  const docStatuses = statusesFromDoc(legalRulesDoc);

  it('every rule in the document is known to the code', () => {
    expect([...docStatuses.keys()].sort()).toEqual([...RULE_IDS].sort());
  });

  it('statuses match exactly', () => {
    for (const id of RULE_IDS) {
      expect({ id, status: RULE_STATUS[id] }).toEqual({ id, status: docStatuses.get(id) });
    }
  });
});

describe('every LR reference in src/core points to an existing rule', () => {
  it('constants.ts only references known rules', () => {
    const source = readFileSync(resolve(__dirname, 'constants.ts'), 'utf8');
    for (const match of source.matchAll(/LR-\d+/g)) {
      expect(RULE_IDS).toContain(match[0]);
    }
  });
});

describe('unverified rule mechanism', () => {
  const allOk = Object.fromEntries(RULE_IDS.map((id) => [id, 'OK'])) as Record<RuleId, RuleStatus>;

  it('reports VERIFY rules sorted and de-duplicated', () => {
    expect(unverifiedRules(['LR-07', 'LR-02', 'LR-07'])).toEqual(['LR-02', 'LR-07']);
    expect(usesUnverifiedRule(['LR-02'])).toBe(true);
  });

  it('reports nothing when all used rules are OK', () => {
    expect(unverifiedRules(['LR-02', 'LR-07'], allOk)).toEqual([]);
    expect(usesUnverifiedRule(['LR-02'], allOk)).toBe(false);
    expect(usesUnverifiedRule([], RULE_STATUS)).toBe(false);
  });
});

describe('LR-01 categories', () => {
  it('cover § 2 Nr. 1–17 exactly once with unique keys', () => {
    expect(BETRKV_CATEGORIES.map((c) => c.nr)).toEqual(Array.from({ length: 17 }, (_, i) => i + 1));
    expect(new Set(BETRKV_CATEGORIES.map((c) => c.key)).size).toBe(17);
  });
});
