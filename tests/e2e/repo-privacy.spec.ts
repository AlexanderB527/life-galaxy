import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

const ROOT = process.cwd();
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dev-dist',
  'playwright-report',
  'test-results',
  'coverage',
  'reports',
  'tests',
  'references',
  'build',
  '.gradle',
]);
const SECRET_EXTENSIONS = ['.jks', '.keystore', '.p12', '.pfx'];
const SECRET_FILENAMES = new Set(['keystore.properties', 'google-services.json']);
const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.yml', '.yaml',
  '.html', '.css', '.gradle', '.xml', '.properties', '.kt', '.java', '.sh', '.toml', '.txt',
]);

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, files);
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

const allFiles = walk(ROOT);

test.describe('AC9: статическая проверка репозитория', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome', 'static check runs once');
  });

  test('нет keystore/секретных файлов, токенов и dangerouslySetInnerHTML', async () => {
    const rel = (file: string) => relative(ROOT, file).split(sep).join('/');

    const secretFiles = allFiles.filter((file) => {
      const lower = file.toLowerCase();
      const name = lower.split(sep).pop() ?? '';
      if (SECRET_EXTENSIONS.some((ext) => lower.endsWith(ext))) return true;
      if (SECRET_FILENAMES.has(name)) return true;
      if ((name === '.env' || name.startsWith('.env.')) && name !== '.env.example') return true;
      return false;
    });
    expect(secretFiles.map(rel), 'no secret/keystore files in working tree').toEqual([]);

    const tokenPatterns: Array<{ name: string; regex: RegExp }> = [
      { name: 'private key block', regex: new RegExp('BEGIN ' + '(RSA |EC |OPENSSH |DSA )?PRIVATE KEY') },
      { name: 'GitHub classic token', regex: new RegExp('gh' + 'p_[A-Za-z0-9]{20,}') },
      { name: 'GitHub fine-grained token', regex: new RegExp('github_' + 'pat_[A-Za-z0-9_]{20,}') },
      { name: 'AWS access key', regex: new RegExp('AK' + 'IA[0-9A-Z]{16}') },
      { name: 'Slack token', regex: new RegExp('xox' + '[baprs]-[A-Za-z0-9-]{10,}') },
    ];

    const hits: string[] = [];
    for (const file of allFiles) {
      const ext = extname(file).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext)) continue;
      const stats = statSync(file);
      if (stats.size > 2 * 1024 * 1024) continue;
      let content: string;
      try {
        content = readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      for (const pattern of tokenPatterns) {
        if (pattern.regex.test(content)) hits.push(`${rel(file)}: ${pattern.name}`);
      }
    }
    expect(hits, 'no token-like secrets in text files').toEqual([]);

    const innerHtmlFiles = allFiles
      .filter((file) => {
        const relPath = rel(file);
        return relPath.startsWith('src/') && /\.(ts|tsx|js|jsx)$/.test(relPath);
      })
      .filter((file) => readFileSync(file, 'utf8').includes('dangerouslySet' + 'InnerHTML'));
    expect(innerHtmlFiles.map(rel), 'no dangerouslySetInnerHTML in src').toEqual([]);

    const gitignore = readFileSync(join(ROOT, '.gitignore'), 'utf8');
    for (const entry of ['playwright-report/', 'test-results/', '*.jks', '*.keystore']) {
      expect(gitignore, `.gitignore contains ${entry}`).toContain(entry);
    }
  });

  test('в public есть PWA-иконки и манифест генерируется сборкой', async () => {
    for (const file of ['icon.svg', 'pwa-192.png', 'pwa-512.png', 'apple-touch-icon.png']) {
      expect(statSync(join(ROOT, 'public', file)).isFile(), `public/${file}`).toBe(true);
    }
    for (const file of ['index.html', 'manifest.webmanifest', 'sw.js']) {
      expect(statSync(join(ROOT, 'dist', file)).isFile(), `dist/${file} (run npm run build first)`).toBe(true);
    }
  });
});
