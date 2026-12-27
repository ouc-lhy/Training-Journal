const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    throw error;
  }
}

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}

function loadPageDefinition(relativeJs) {
  let definition = null;
  const previousPage = global.Page;
  global.Page = (config) => {
    definition = config;
  };
  const resolved = path.join(root, relativeJs);
  delete require.cache[require.resolve(resolved)];
  require(resolved);
  global.Page = previousPage;
  return definition;
}

function checkTagBalance(wxml, file) {
  const stack = [];
  const voidTags = new Set(['input', 'image', 'switch', 'icon', 'progress', 'slider', 'checkbox']);
  let index = 0;
  while (index < wxml.length) {
    const open = wxml.indexOf('<', index);
    if (open === -1) break;
    if (wxml.startsWith('<!--', open)) {
      const end = wxml.indexOf('-->', open + 4);
      assert.notEqual(end, -1, `${file}: unclosed comment`);
      index = end + 3;
      continue;
    }
    let cursor = open + 1;
    let quote = null;
    while (cursor < wxml.length) {
      const char = wxml[cursor];
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        break;
      }
      cursor += 1;
    }
    assert.ok(cursor < wxml.length, `${file}: unclosed tag starting near ${open}`);
    const raw = wxml.slice(open + 1, cursor).trim();
    index = cursor + 1;
    if (!raw || raw.startsWith('!') || raw.startsWith('?')) continue;
    const closing = raw.startsWith('/');
    const selfClosing = raw.endsWith('/');
    const nameMatch = raw.match(/^\/?\s*([a-zA-Z][\w-]*)/);
    assert.ok(nameMatch, `${file}: cannot parse tag ${raw.slice(0, 60)}`);
    const tag = nameMatch[1];
    if (closing) {
      const last = stack.pop();
      assert.equal(last, tag, `${file}: closing </${tag}> but expected </${last}>`);
    } else if (!selfClosing && !voidTags.has(tag)) {
      stack.push(tag);
    }
  }
  assert.deepEqual(stack, [], `${file}: unclosed tags ${stack.join(', ')}`);
}

console.log('static configuration tests');

test('app.json pages all have four page files', () => {
  const app = JSON.parse(read('app.json'));
  assert.ok(Array.isArray(app.pages) && app.pages.length === 6);
  app.pages.forEach((page) => {
    ['js', 'json', 'wxml', 'wxss'].forEach((extension) => {
      assert.ok(fs.existsSync(path.join(root, `${page}.${extension}`)), `missing ${page}.${extension}`);
    });
  });
  assert.equal(app.tabBar.list.length, 5);
  app.tabBar.list.forEach((item) => {
    assert.ok(app.pages.includes(item.pagePath));
    assert.ok(fs.existsSync(path.join(root, item.iconPath)), `missing ${item.iconPath}`);
    assert.ok(fs.existsSync(path.join(root, item.selectedIconPath)), `missing ${item.selectedIconPath}`);
  });
});

test('all JSON configs parse', () => {
  ['app.json', 'sitemap.json', 'project.config.json'].forEach((file) => {
    assert.doesNotThrow(() => JSON.parse(read(file)), file);
  });
  ['home', 'plan', 'workout', 'library', 'body', 'stats'].forEach((name) => {
    assert.doesNotThrow(() => JSON.parse(read(`pages/${name}/index.json`)), name);
  });
});

test('every WXML event handler exists on its page definition', () => {
  ['home', 'plan', 'workout', 'library', 'body', 'stats'].forEach((name) => {
    const definition = loadPageDefinition(`pages/${name}/index.js`);
    const wxml = read(`pages/${name}/index.wxml`);
    const handlers = new Set();
    const regex = /\b(?:bind|catch)[a-z]+="([^"]+)"/g;
    let match = regex.exec(wxml);
    while (match) {
      handlers.add(match[1]);
      match = regex.exec(wxml);
    }
    handlers.forEach((handler) => {
      assert.equal(typeof definition[handler], 'function', `${name}: missing handler ${handler}`);
    });
    assert.ok(handlers.size > 0, `${name}: no handlers found`);
  });
});

test('every WXML template has balanced tags', () => {
  ['home', 'plan', 'workout', 'library', 'body', 'stats'].forEach((name) => {
    checkTagBalance(read(`pages/${name}/index.wxml`), name);
  });
});

test('required initial action catalog has six actions per built-in category', () => {
  const { CATEGORY_SEEDS, ACTION_SEEDS, createInitialState } = require('../utils/catalog');
  assert.equal(CATEGORY_SEEDS.length, 8);
  CATEGORY_SEEDS.forEach((category) => {
    const count = ACTION_SEEDS.filter((action) => action.categoryId === category.id).length;
    assert.equal(count, 6, category.name);
  });
  const state = createInitialState();
  assert.equal(state.actions.length, 48);
});

test('statistics detail renders saved workout images', () => {
  const wxml = read('pages/stats/index.wxml');
  assert.match(wxml, /selectedDetail\.workout\.images/);
  assert.match(wxml, /<image[^>]*src="\{\{imagePath\}\}"/);
});

test('packOptions ignores tests, reports and local coverage tooling', () => {
  const config = JSON.parse(read('project.config.json'));
  const ignored = new Set((config.packOptions.ignore || []).map((item) => item.value));
  ['tests', 'docs', 'coverage', 'node_modules', 'package.json', 'pnpm-lock.yaml', '.c8rc.json']
    .forEach((name) => assert.equal(ignored.has(name), true, name));
});

console.log(`\n${passed} static tests passed.`);
