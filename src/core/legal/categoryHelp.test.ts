import { describe, expect, it } from 'vitest';
import { formatGermanDate, isoDate } from '../dates';
import { CATEGORY_HELP } from './categoryHelp';
import { NR15_AB_NOT_FOR_INSTALLATIONS_FROM, NR15_CABLE_FEES_ALLOCATABLE_UNTIL } from './constants';

describe('category help texts', () => {
  it('Nr. 15 uses the dates from the constants (T-54.13, LR-01)', () => {
    const text = CATEGORY_HELP.antenne_breitband;
    expect(text).toContain(formatGermanDate(isoDate(NR15_CABLE_FEES_ALLOCATABLE_UNTIL)));
    expect(text).toContain(formatGermanDate(isoDate(NR15_AB_NOT_FOR_INSTALLATIONS_FROM)));
  });
});
