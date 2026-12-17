/**
 * Automated verification suite for LINUX DO 帖子截图.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function runTest(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('Running LINUX DO Shot verification suite...\n');

// 1. Validate generated tri-band PNG icons
runTest('Tri-band LINUX DO PNG icons exist with valid headers & dimensions', () => {
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const size of [16, 32, 48, 128]) {
    const file = path.join(ROOT, 'src/icons', `icon${size}.png`);
    assert.ok(fs.existsSync(file), `Missing ${file}`);
    const buf = fs.readFileSync(file);
    assert.ok(buf.subarray(0, 8).equals(pngSig), `Invalid PNG header in icon${size}.png`);
    assert.equal(buf.readUInt32BE(16), size);
    assert.equal(buf.readUInt32BE(20), size);
  }
});

// 2. Validate Chrome & Firefox dist manifests & referenced files
for (const target of ['chrome', 'firefox']) {
  runTest(`dist/${target} manifest and all referenced files are valid`, () => {
    const dir = path.join(ROOT, 'dist', target);
    const manifestPath = path.join(dir, 'manifest.json');
    assert.ok(fs.existsSync(manifestPath), `Missing ${manifestPath}`);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.manifest_version, 3);
    assert.ok(manifest.icons && manifest.icons['128'] === 'icons/icon128.png');
    for (const iconPath of Object.values(manifest.icons)) {
      assert.ok(fs.existsSync(path.join(dir, iconPath)), `Missing icon ${iconPath}`);
    }

    if (target === 'chrome') {
      assert.equal(manifest.background.service_worker, 'background/background.js');
      assert.ok(fs.existsSync(path.join(dir, manifest.background.service_worker)));
    } else {
      assert.deepEqual(manifest.background.scripts, ['background/background.js']);
      assert.ok(manifest.browser_specific_settings?.gecko?.id);
      assert.deepEqual(
        manifest.browser_specific_settings?.gecko?.data_collection_permissions?.required,
        ['none']
      );
      assert.ok(fs.existsSync(path.join(dir, manifest.background.scripts[0])));
    }

    assert.ok(fs.existsSync(path.join(dir, manifest.action.default_popup)));
    for (const cs of manifest.content_scripts) {
      for (const jsFile of cs.js || []) {
        assert.ok(fs.existsSync(path.join(dir, jsFile)), `Missing JS ${jsFile}`);
      }
      for (const cssFile of cs.css || []) {
        assert.ok(fs.existsSync(path.join(dir, cssFile)), `Missing CSS ${cssFile}`);
      }
    }
  });
}

// 3. Syntax check every JS file under src/
runTest('All JavaScript source files pass Node syntax check', () => {
  const walk = (dir) => {
    const files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) files.push(...walk(full));
      else if (entry.name.endsWith('.js')) files.push(full);
    }
    return files;
  };
  const jsFiles = walk(path.join(ROOT, 'src'));
  assert.ok(jsFiles.length >= 8);
  for (const f of jsFiles) {
    execFileSync(process.execPath, ['--check', f]);
  }
});

// 4. Verify native CSS token builder & pure-path tri-band SVG logo
runTest('Native token builder & tri-band SVG logo match LINUX DO white style', () => {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/shared/native-tokens.js'), 'utf8'),
    sandbox
  );
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/card-builder.js'), 'utf8'),
    sandbox
  );

  assert.equal(sandbox.LShotTokens.isDarkColor('#111111'), true);
  assert.equal(sandbox.LShotTokens.isDarkColor('#ffffff'), false);

  const css = sandbox.LShotTokens.buildCardCss({ width: 680 });
  assert.ok(css.includes('--secondary: #ffffff;'));
  assert.ok(css.includes('background: var(--secondary);'));
  assert.ok(css.includes('color: var(--primary);'));
  assert.ok(css.includes('.lshot-brand-bar'));
  assert.ok(css.includes('.lshot-cooked svg.d-icon'));

  const logoSvg = sandbox.LShotCardBuilder.LINUXDO_LOGO_SVG;
  assert.ok(logoSvg.includes('#1c1c1e') && logoSvg.includes('#f0f0f0') && logoSvg.includes('#ffb003'));
  assert.ok(!logoSvg.includes('clipPath'), 'Vector logo should use pure paths without clipPath IDs');
});

// 5. Verify extractor guards against Discourse virtual-scroll cloaked placeholders
runTest('Extractor rejects cloaked empty Discourse posts instead of falling back to 匿名用户', () => {
  const sandbox = { URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/extractor.js'), 'utf8'),
    sandbox
  );

  const cloakedMockEl = {
    id: 'post_12',
    isConnected: true,
    classList: { contains: (c) => c === 'cloaked' },
    matches: () => false,
    getAttribute: () => null,
    querySelector: () => null,
  };

  assert.equal(sandbox.LShotExtractor.isPostMounted(cloakedMockEl), false);
  assert.equal(
    sandbox.LShotExtractor.extractPost(cloakedMockEl, {}, {}, { href: 'https://linux.do/t/topic/123', origin: 'https://linux.do', pathname: '/t/topic/123' }),
    null
  );
});

// 6. Verify extractPostDate ignores generic "发布日期" tooltip and reads .relative-date
runTest('extractPostDate prefers inner .relative-date over outer <a title="发布日期">', () => {
  const sandbox = { URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/extractor.js'), 'utf8'),
    sandbox
  );

  const relNode = {
    getAttribute: (k) => (k === 'data-time' ? '1797305400000' : (k === 'title' ? '2026年12月15日' : null)),
    textContent: '23 小时',
  };
  const outerLinkNode = {
    getAttribute: (k) => (k === 'title' ? '发布日期' : null),
    textContent: '23 小时',
  };
  const mockPostWithRel = {
    querySelector: (sel) => (sel.includes('.relative-date') ? relNode : outerLinkNode),
  };
  const formatted = sandbox.LShotExtractor.extractPostDate(mockPostWithRel);
  assert.ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(formatted), `Expected formatted timestamp, got: ${formatted}`);

  // When only outer <a title="发布日期">23 小时</a> exists, must use textContent ("23 小时"), never "发布日期"
  const mockPostLinkOnly = {
    querySelector: (sel) => (sel.includes('a') && !sel.includes('.relative-date') && !sel.includes('time') ? outerLinkNode : null),
  };
  assert.equal(sandbox.LShotExtractor.extractPostDate(mockPostLinkOnly), '23 小时');
});

// 7. Verify extractBoosts captures all .discourse-boosts__bubble items including duplicate texts
runTest('extractBoosts captures every .discourse-boosts__bubble with avatar and cooked content', () => {
  const sandbox = { URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/extractor.js'), 'utf8'),
    sandbox
  );

  const makeBubble = (avatarSrc, text) => {
    const cookedNode = {
      textContent: text,
      innerHTML: `<p>${text}</p>`,
      cloneNode: () => ({
        textContent: text,
        innerHTML: `<p>${text}</p>`,
        querySelectorAll: () => [],
        querySelector: () => null,
      }),
    };
    const avatarNode = { getAttribute: (k) => (k === 'src' ? avatarSrc : null) };
    return {
      className: 'discourse-boosts__bubble --actionable',
      closest: () => null,
      contains: () => false,
      querySelector: (sel) => {
        if (sel.includes('avatar')) return avatarNode;
        if (sel.includes('discourse-boosts__cooked')) return cookedNode;
        return null;
      },
    };
  };

  const b1 = makeBubble('/user_avatar/linux.do/u1/24/1_2.png', '是不是有点太露骨了');
  const b2 = makeBubble('/user_avatar/linux.do/u2/24/2_2.png', '是不是有点太露骨了');
  const b3 = makeBubble('/user_avatar/linux.do/u3/24/3_2.png', '深度思考中');

  const mockPost = {
    querySelectorAll: (sel) => (sel === '.discourse-boosts__bubble' ? [b1, b2, b3] : []),
  };

  const boosts = sandbox.LShotExtractor.extractBoosts(mockPost, {}, 'https://linux.do/t/topic/3364127');
  assert.equal(boosts.length, 3);
  assert.equal(boosts[0].avatarUrl, 'https://linux.do/user_avatar/linux.do/u1/48/1_2.png');
  assert.equal(boosts[0].text, '是不是有点太露骨了');
  assert.equal(boosts[1].text, '是不是有点太露骨了');
  assert.equal(boosts[2].text, '深度思考中');
});

// 8. Verify stripInvisibleChars removes zero-width watermarks while preserving compound emojis
runTest('stripInvisibleChars removes zero-width watermarks while keeping compound emojis', () => {
  const sandbox = { URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/extractor.js'), 'utf8'),
    sandbox
  );

  const poisoned = '测\u200B试\u200C文\uFEFF本\u2060\u200D与 👨‍👩‍👧 表情';
  const cleaned = sandbox.LShotExtractor.stripInvisibleChars(poisoned);
  assert.equal(cleaned, '测试文本与 👨‍👩‍👧 表情');
});

// 9. Verify extractReactions & extractTopicMap extract emojis, stats, and avatars
runTest('extractReactions and extractTopicMap extract native Discourse reactions & topic stats', () => {
  const sandbox = { URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/extractor.js'), 'utf8'),
    sandbox
  );

  const mockCounter = {
    innerHTML: '<div class="discourse-reactions-list"><img class="emoji" src="/images/emoji/heart.png"></div><span class="reactions-counter">32</span>',
    textContent: '32',
    cloneNode: function () { return this; },
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  const mockPost = {
    querySelector: (sel) => (sel.includes('discourse-reactions-counter') ? mockCounter : null),
  };
  const reactionsHtml = sandbox.LShotExtractor.extractReactions(mockPost, {}, 'https://linux.do/t/topic/1');
  assert.ok(reactionsHtml.includes('32') && reactionsHtml.includes('discourse-reactions-list'));

  const statViews = {
    classList: { contains: () => false },
    closest: () => null,
    textContent: '786 浏览量',
    cloneNode: function () { return this; },
    querySelectorAll: () => [],
    querySelector: (s) => (s.startsWith('.number') ? { textContent: '786' } : (s.includes('label') ? { textContent: '浏览量' } : null)),
  };
  const statDupBug = {
    classList: { contains: () => false },
    closest: () => null,
    textContent: '5',
    cloneNode: function () { return this; },
    querySelectorAll: () => [],
    querySelector: (s) => (s.includes('.number') ? { textContent: '5' } : null),
  };
  const av1 = { getAttribute: (k) => (k === 'src' ? '/user_avatar/linux.do/a/24/1_2.png' : null) };
  const mockMap = {
    querySelectorAll: (sel) => {
      if (sel.includes('img.avatar')) return [av1];
      if (sel.includes('topic-map__stat')) return [statViews, statDupBug];
      return [];
    },
  };
  const mockOp = {
    querySelector: (sel) => (sel === '.topic-map' ? mockMap : null),
  };
  const tm = sandbox.LShotExtractor.extractTopicMap(mockOp, 1, {}, 'https://linux.do/t/topic/1');
  assert.equal(tm.stats.length, 1);
  assert.equal(tm.stats[0].value, '786');
  assert.equal(tm.stats[0].label, '浏览量');
  assert.equal(tm.avatars[0], 'https://linux.do/user_avatar/linux.do/a/48/1_2.png');
});

// 10. Verify sanitizeCooked preserves <pre><code> inside .codeblock-button-wrapper while removing copy buttons
runTest('sanitizeCooked preserves code blocks wrapped in .codeblock-button-wrapper', () => {
  const sandbox = { URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/extractor.js'), 'utf8'),
    sandbox
  );

  let removedCopyBtn = false;
  let removedWrapper = false;
  const copyBtnEl = { remove: () => { removedCopyBtn = true; } };
  const wrapperEl = { remove: () => { removedWrapper = true; } };
  const fakeClone = {
    innerHTML: '<div class="codeblock-button-wrapper"><pre><code>PGP BLOCK</code></pre></div>',
    childNodes: [],
    querySelectorAll: (sel) => {
      if (sel.includes('.codeblock-button-wrapper') && !sel.includes('>')) return [wrapperEl];
      if (sel.includes('.codeblock-buttons')) return [copyBtnEl];
      return [];
    },
  };
  const fakeCooked = {
    cloneNode: () => fakeClone,
    querySelectorAll: () => [],
  };

  const out = sandbox.LShotExtractor.sanitizeCooked(fakeCooked, {}, {}, 'https://linux.do/t/topic/1');
  assert.equal(removedCopyBtn, true, 'Copy buttons should be removed');
  assert.equal(removedWrapper, false, '.codeblock-button-wrapper must NOT be removed');
  assert.ok(out.includes('<pre><code>PGP BLOCK</code></pre>'));
});

// 11. Verify extractPost scopes author lookup to its own .topic-meta-data (no cross-quote name leak)
runTest('extractPost does not steal .full-name from nested quote/reply blocks', () => {
  const sandbox = { URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/extractor.js'), 'utf8'),
    sandbox
  );

  const ownNames = {
    querySelector: (sel) => (sel.includes('.username') ? { textContent: 'ylvbase', getAttribute: () => 'ylvbase' } : null),
  };
  const ownMeta = {
    querySelector: (sel) => (sel === '.names' ? ownNames : null),
  };
  const mockPost = {
    id: 'post_49',
    matches: () => false,
    getAttribute: () => '49',
    querySelectorAll: () => [],
    querySelector: (sel) => {
      if (sel.includes('.topic-meta-data')) return ownMeta;
      if (sel.includes('.cooked')) return { textContent: 'reply body', cloneNode: () => ({ innerHTML: '<p>reply body</p>', childNodes: [], querySelectorAll: () => [] }), querySelectorAll: () => [] };
      // If code wrongly queried postEl for .names .full-name a, return a leaked name!
      if (sel.includes('.full-name')) return { textContent: '吹水命师' };
      return null;
    },
  };

  const snap = sandbox.LShotExtractor.extractPost(mockPost, {}, {}, { href: 'https://linux.do/t/topic/3370992/49', origin: 'https://linux.do', pathname: '/t/topic/3370992/49' });
  assert.equal(snap.displayName, 'ylvbase');
  assert.equal(snap.username, 'ylvbase');
});

// 12. Verify renderer safe scale clamping
runTest('Renderer safely clamps ultra-tall posts within browser canvas limits', () => {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(
    fs.readFileSync(path.join(ROOT, 'src/content/renderer.js'), 'utf8'),
    sandbox
  );

  assert.equal(sandbox.LShotRenderer.computeSafeScale(680, 1200, 2), 2);
  const clamped = sandbox.LShotRenderer.computeSafeScale(680, 10000, 3);
  assert.ok(clamped <= 1.5 && clamped >= 1);
});

// 12. Verify release ZIPs (if present) contain only POSIX forward-slash paths (AMO compliant)
runTest('Release ZIP archives use forward slashes only (no Windows backslashes)', () => {
  for (const target of ['chrome', 'firefox']) {
    const zipPath = path.join(ROOT, 'release', `linuxdo-shot-${target}-v1.0.0.zip`);
    if (!fs.existsSync(zipPath)) continue;
    const buf = fs.readFileSync(zipPath);
    // Scan all local file headers (PK\x03\x04)
    let pos = 0;
    let count = 0;
    while (pos < buf.length - 30) {
      if (buf.readUInt32LE(pos) === 0x04034b50) {
        const nameLen = buf.readUInt16LE(pos + 26);
        const extraLen = buf.readUInt16LE(pos + 28);
        const compSize = buf.readUInt32LE(pos + 18);
        const name = buf.subarray(pos + 30, pos + 30 + nameLen).toString('utf8');
        assert.ok(!name.includes('\\'), `Backslash found in ${zipPath}: ${name}`);
        count++;
        pos += 30 + nameLen + extraLen + compSize;
      } else {
        break;
      }
    }
    assert.ok(count >= 10, `Expected >= 10 entries in ${zipPath}, got ${count}`);
  }
});

if (!process.exitCode) {
  console.log('\nAll tests passed!');
}
