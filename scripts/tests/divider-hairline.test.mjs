import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const css = fs.readFileSync(path.join(root, 'frontend/src/styles/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const sidesOf = {
  'border-width': ['top', 'right', 'bottom', 'left'],
  'border-inline-width': ['left', 'right'],
  'border-block-width': ['top', 'bottom'],
  'border-top-width': ['top'],
  'border-right-width': ['right'],
  'border-bottom-width': ['bottom'],
  'border-left-width': ['left']
};

/** Classes a compound selector such as `.border-t.border-divider` or `.border-t:where(.border-divider)` requires, or null for any other selector. */
function requiredClasses(selector) {
  const compact = selector.trim().replace(/:where\(\s*(\.[\w-]+)\s*\)/g, '$1');
  if (!/^(\.[\w-]+)+$/.test(compact)) return null;
  return compact.slice(1).split('.');
}

/** The sides app.css's own divider rules set a width on, for an element with these classes. */
function hairlineSides(classes) {
  const sides = new Set();
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.includes('border-divider')) continue;
    const matches = selectors.split(',').some((selector) => {
      const required = requiredClasses(selector);
      return required !== null && required.every((name) => classes.includes(name));
    });
    if (!matches) continue;
    for (const [, property] of body.matchAll(/([\w-]+)\s*:/g)) sidesOf[property]?.forEach((side) => sides.add(side));
  }
  return ['top', 'right', 'bottom', 'left'].filter((side) => sides.has(side));
}

describe('divider hairlines', () => {
  it('thins a divider only on the sides its border utility draws', () => {
    assert.notEqual(css.length, 0);
    assert.deepEqual(hairlineSides(['border-t', 'border-divider']), ['top']);
    assert.deepEqual(hairlineSides(['border-b', 'border-divider']), ['bottom']);
    assert.deepEqual(hairlineSides(['border-l', 'border-divider']), ['left']);
    assert.deepEqual(hairlineSides(['border-r', 'border-divider']), ['right']);
    assert.deepEqual(hairlineSides(['border-y', 'border-divider']), ['top', 'bottom']);
    assert.deepEqual(hairlineSides(['border', 'border-divider']), ['top', 'right', 'bottom', 'left']);
    assert.deepEqual(hairlineSides(['border-[0.5px]', 'border-divider']), []);
  });
});
