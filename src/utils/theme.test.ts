import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getChartThemePalette,
  getThemeOptionMeta,
  isNightThemeMode,
  normalizeThemeMode,
  toggleNightThemeMode,
} from './theme';

test('normalizeThemeMode validates light, dark, and eyecare with light fallback', () => {
  assert.equal(normalizeThemeMode('light'), 'light');
  assert.equal(normalizeThemeMode('dark'), 'dark');
  assert.equal(normalizeThemeMode('eyecare'), 'eyecare');
  assert.equal(normalizeThemeMode('unknown'), 'light');
  assert.equal(normalizeThemeMode(undefined), 'light');
});

test('toggleNightThemeMode switches cleanly between light and preferred night theme', () => {
  assert.equal(isNightThemeMode('light'), false);
  assert.equal(isNightThemeMode('dark'), true);
  assert.equal(isNightThemeMode('eyecare'), true);

  assert.equal(toggleNightThemeMode('light', 'dark'), 'dark');
  assert.equal(toggleNightThemeMode('light', 'eyecare'), 'eyecare');
  assert.equal(toggleNightThemeMode('dark', 'dark'), 'light');
  assert.equal(toggleNightThemeMode('eyecare', 'eyecare'), 'light');
});

test('getThemeOptionMeta and getChartThemePalette provide distinct night & eyecare palettes', () => {
  const eyecareMeta = getThemeOptionMeta('eyecare');
  assert.match(eyecareMeta.label, /护眼/);

  const lightPalette = getChartThemePalette('light');
  const darkPalette = getChartThemePalette('dark');
  const eyePalette = getChartThemePalette('eyecare');

  assert.equal(lightPalette.isNight, false);
  assert.equal(darkPalette.isNight, true);
  assert.equal(eyePalette.isNight, true);
  assert.notEqual(darkPalette.canvasBg, lightPalette.canvasBg);
  assert.notEqual(eyePalette.canvasBg, darkPalette.canvasBg);
});
