// 프로그램에 함께 들어가는 부품·글꼴의 라이선스를 모아 THIRD-PARTY-LICENSES.md 를 만든다.
// 부품을 더하거나 올린 뒤 `npm run licenses` 로 다시 만든다.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const MODULES = join(ROOT, 'node_modules');

/** 화면을 빌드할 때 그 안에 섞여 들어가서 dependencies 에는 없는 것 */
const BUNDLED = ['react', 'react-dom', '@fontsource/noto-sans-kr', '@fontsource/hahmlet', '@fontsource/d2coding'];

/** 묶음 안에 라이선스 파일이 없으면 같은 프로젝트의 다른 묶음에 든 글을 쓴다 */
const SAME_PROJECT = {
  '@zxcvbn-ts/core': '@zxcvbn-ts/dictionary-compression',
  '@zxcvbn-ts/language-common': '@zxcvbn-ts/dictionary-compression',
};

/** 아이콘 모양은 묶음을 쓰지 않고 그림만 가져와서 글을 여기 둔다 */
const LUCIDE = `ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

Some Lucide icons are derived from the Feather project:

The MIT License (MIT)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

const manifest = (name) => JSON.parse(readFileSync(join(MODULES, name, 'package.json'), 'utf8'));

function withDependencies(names, found = new Set()) {
  for (const name of names) {
    if (found.has(name)) continue;
    found.add(name);
    withDependencies(Object.keys(manifest(name).dependencies ?? {}), found);
  }
  return found;
}

const readMatching = (name, pattern) =>
  readdirSync(join(MODULES, name))
    .filter((file) => pattern.test(file))
    .map((file) => readFileSync(join(MODULES, name, file), 'utf8').trim());

const licenseTexts = (name) => readMatching(name, /^(licen[cs]e|copying)/i);
const noticeTexts = (name) => readMatching(name, /^(notice|third)/i);

function describe(name) {
  const { version, license, repository, homepage } = manifest(name);
  const own = licenseTexts(name);
  const texts = own.length > 0 ? own : licenseTexts(SAME_PROJECT[name] ?? name);
  if (!license || texts.length === 0) throw new Error(`${name} 의 라이선스를 찾지 못했습니다`);
  const home = (repository?.url ?? repository ?? homepage ?? '').replace(/^git\+/, '').replace(/\.git$/, '');
  return { name, version, license, home, texts: [...texts, ...noticeTexts(name)] };
}

const app = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const parts = [
  ...[...withDependencies([...Object.keys(app.dependencies), ...BUNDLED])].sort().map(describe),
  describe('electron'),
  { name: 'Lucide (아이콘 모양)', version: '-', license: 'ISC', home: 'https://lucide.dev', texts: [LUCIDE] },
];

const table = parts.map((part) => `| ${part.name} | ${part.version} | ${part.license} | ${part.home} |`);
const texts = parts.map((part) => `## ${part.name}\n\n\`\`\`text\n${part.texts.join('\n\n---\n\n')}\n\`\`\``);

const page = `# 함께 들어가는 부품의 라이선스

beomkey 는 아래 부품과 글꼴을 고치지 않고 함께 담습니다. Lucide 아이콘만 모서리를 각지게 다듬어 씁니다. 모두 돈을 내지 않고 쓰고 배포할 수 있습니다.
이 파일은 \`npm run licenses\` 로 만듭니다.

Electron 안에 든 Chromium 과 Node.js 의 라이선스는 설치한 폴더의 \`LICENSES.chromium.html\` 에 있습니다.

| 부품 | 버전 | 라이선스 | 있는 곳 |
|---|---|---|---|
${table.join('\n')}

${texts.join('\n\n')}
`;

writeFileSync(join(ROOT, 'THIRD-PARTY-LICENSES.md'), page.replaceAll('\r\n', '\n'));
console.log(`부품 ${parts.length}개의 라이선스를 적었습니다.`);
