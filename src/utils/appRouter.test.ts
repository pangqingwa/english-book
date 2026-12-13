import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_ROUTES,
  buildHashFromRoute,
  getRouteDefinition,
  getRoutesByDomain,
  isValidBookId,
  isValidNavSection,
  parseRouteFromHash,
} from './appRouter';

test('APP_ROUTES covers overview, learning, review, mistakes, and user_system domains uniquely', () => {
  assert.equal(APP_ROUTES.length, 16);
  const ids = new Set(APP_ROUTES.map((r) => r.id));
  assert.equal(ids.size, APP_ROUTES.length);

  assert.ok(getRoutesByDomain('overview').some((r) => r.id === 'dashboard'));
  assert.ok(getRoutesByDomain('learning').some((r) => r.id === 'curriculum'));
  assert.ok(getRoutesByDomain('learning').some((r) => r.id === 'vocabulary'));
  assert.ok(getRoutesByDomain('learning').some((r) => r.id === 'listening'));
  assert.ok(getRoutesByDomain('review').some((r) => r.id === 'quiz'));
  assert.ok(getRoutesByDomain('review').some((r) => r.id === 'zhongkao'));
  assert.ok(getRoutesByDomain('mistakes').some((r) => r.id === 'mistakes'));
  assert.ok(getRoutesByDomain('user_system').some((r) => r.id === 'settings'));
});

test('parseRouteFromHash resolves valid routes, aliases, query params, and fallback safely', () => {
  assert.deepEqual(parseRouteFromHash(''), { section: 'dashboard' });
  assert.deepEqual(parseRouteFromHash('#/'), { section: 'dashboard' });
  assert.deepEqual(parseRouteFromHash('#/vocabulary'), { section: 'vocabulary' });
  assert.deepEqual(parseRouteFromHash('#/mistakes'), { section: 'mistakes' });
  assert.deepEqual(parseRouteFromHash('#/zhongkao'), { section: 'zhongkao' });

  // Aliases
  assert.deepEqual(parseRouteFromHash('#/account'), { section: 'settings' });
  assert.deepEqual(parseRouteFromHash('#/review'), { section: 'zhongkao' });
  assert.deepEqual(parseRouteFromHash('#/flashcards'), { section: 'vocabulary' });
  assert.deepEqual(parseRouteFromHash('#/practice'), { section: 'quiz' });

  // Query params
  assert.deepEqual(parseRouteFromHash('#/curriculum?book=7a&unit=7a-u1'), {
    section: 'curriculum',
    bookId: '7a',
    unitId: '7a-u1',
  });

  // Invalid book / unknown section fallbacks
  assert.deepEqual(parseRouteFromHash('#/curriculum?book=invalid'), {
    section: 'curriculum',
  });
  assert.deepEqual(parseRouteFromHash('#/nonexistent-route'), {
    section: 'dashboard',
  });
});

test('buildHashFromRoute formats canonical hashes and omits empty params', () => {
  assert.equal(buildHashFromRoute('dashboard'), '#/dashboard');
  assert.equal(buildHashFromRoute('vocabulary'), '#/vocabulary');
  assert.equal(
    buildHashFromRoute('curriculum', { bookId: '7a', unitId: '7a-u1' }),
    '#/curriculum?book=7a&unit=7a-u1',
  );
  assert.equal(buildHashFromRoute('curriculum', { bookId: '8b', unitId: null }), '#/curriculum?book=8b');
});

test('validation and route lookup helpers work accurately', () => {
  assert.equal(isValidNavSection('vocabulary'), true);
  assert.equal(isValidNavSection('unknown'), false);
  assert.equal(isValidBookId('7a'), true);
  assert.equal(isValidBookId('10a'), false);
  assert.equal(getRouteDefinition('mistakes').label, '错题本');
});
