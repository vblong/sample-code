import { AdminPriceBundle } from '@vui/ui';
import {
  bundleForm,
  bundleFormProblem,
  centsToDollars,
  dollarsToCents,
  emptyBundleForm,
  moveBundle,
  nextSortOrder,
  toBundleInput,
} from './price-bundle.utils';

const bundle = (id: number, sortOrder: number): AdminPriceBundle => ({
  id,
  code: `bundle-${id}`,
  name: `Bundle ${id}`,
  priceCents: 500,
  currency: 'USD',
  tokens: 1500,
  isActive: true,
  sortOrder,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('dollarsToCents', () => {
  it('reads amounts with up to two decimals', () => {
    expect(dollarsToCents('5')).toBe(500);
    expect(dollarsToCents('5.5')).toBe(550);
    expect(dollarsToCents('5.99')).toBe(599);
    expect(dollarsToCents(' 0.01 ')).toBe(1);
  });

  it('refuses what is not a positive amount', () => {
    for (const text of ['', '0', '-1', '1.234', 'five', '1,50', '1e3']) {
      expect(dollarsToCents(text)).toBeNull();
    }
  });
});

describe('bundleFormProblem', () => {
  const valid = {
    ...emptyBundleForm(),
    code: 'starter',
    name: 'Starter',
    price: '5',
    tokens: '1500',
  };

  it('accepts a filled form', () => {
    expect(bundleFormProblem(valid)).toBeNull();
  });

  it('refuses a code that is not a slug', () => {
    for (const code of ['', 'Starter', '1starter', 'start er', 'a']) {
      expect(bundleFormProblem({ ...valid, code })).toMatch(/code/);
    }
  });

  it('refuses an empty name', () => {
    expect(bundleFormProblem({ ...valid, name: '  ' })).toMatch(/name/);
  });

  it('refuses a price or tokens that are not positive', () => {
    expect(bundleFormProblem({ ...valid, price: '0' })).toMatch(/price/);
    expect(bundleFormProblem({ ...valid, tokens: '0' })).toMatch(/tokens/);
    expect(bundleFormProblem({ ...valid, tokens: '1.5' })).toMatch(/tokens/);
  });

  it('refuses a currency that is not three letters', () => {
    expect(bundleFormProblem({ ...valid, currency: 'US' })).toMatch(/currency/);
  });
});

describe('form conversion', () => {
  it('round-trips a bundle through the form', () => {
    expect(bundleForm(bundle(1, 10))).toEqual({
      code: 'bundle-1',
      name: 'Bundle 1',
      price: '5.00',
      tokens: '1500',
      currency: 'USD',
      isActive: true,
    });
    expect(toBundleInput(bundleForm(bundle(1, 10)))).toEqual({
      code: 'bundle-1',
      name: 'Bundle 1',
      priceCents: 500,
      tokens: 1500,
      currency: 'USD',
      isActive: true,
    });
  });

  it('formats cents as dollars', () => {
    expect(centsToDollars(1)).toBe('0.01');
    expect(centsToDollars(12345)).toBe('123.45');
  });

  it('upper-cases the currency', () => {
    const form = { ...bundleForm(bundle(1, 10)), currency: 'usd' };
    expect(toBundleInput(form).currency).toBe('USD');
  });
});

describe('nextSortOrder', () => {
  it('puts a new bundle after the last one', () => {
    expect(nextSortOrder([])).toBe(10);
    expect(nextSortOrder([bundle(1, 10), bundle(2, 40)])).toBe(50);
  });
});

describe('moveBundle', () => {
  const list = [bundle(1, 10), bundle(2, 20), bundle(3, 30)];

  it('moves a bundle up or down', () => {
    expect(moveBundle(list, 0, 1)?.map((b) => b.id)).toEqual([2, 1, 3]);
    expect(moveBundle(list, 2, 0)?.map((b) => b.id)).toEqual([3, 1, 2]);
  });

  it('does nothing at an edge or in place', () => {
    expect(moveBundle(list, 0, -1)).toBeNull();
    expect(moveBundle(list, 2, 3)).toBeNull();
    expect(moveBundle(list, 1, 1)).toBeNull();
  });

  it('does not change the list it is given', () => {
    moveBundle(list, 0, 2);
    expect(list.map((b) => b.id)).toEqual([1, 2, 3]);
  });
});
