// Catches the class of bug that silently shipped a broken Workspaces page:
// a component that uses `useState` or `motion` without importing it.
//
// Vite does not fail the build on an undefined identifier — the module only
// throws when React renders it — so a whole page can crash into the error
// boundary while `npm run build` stays green. This walks the renderer sources
// and fails the build instead.
//
// It is intentionally a narrow, dependency-free check rather than a full
// linter: it only looks for well-known React and framer-motion exports.

import fs from 'node:fs';
import path from 'node:path';

const REQUIRED = {
  react: [
    'useState', 'useEffect', 'useRef', 'useMemo', 'useCallback', 'useLayoutEffect',
    'useReducer', 'useContext', 'useId', 'useTransition', 'useDeferredValue',
    'useSyncExternalStore', 'createContext', 'forwardRef', 'lazy', 'Suspense',
  ],
  'framer-motion': [
    'motion', 'AnimatePresence', 'Reorder', 'MotionConfig', 'useReducedMotion',
    'useAnimation', 'useMotionValue', 'useTransform', 'useScroll', 'useSpring',
  ],
};

const ROOT = 'src';

function sourceFiles(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, found);
    else if (/\.jsx?$/.test(entry.name)) found.push(full);
  }
  return found;
}

// Blank out comments and string/template literals so a name mentioned in prose
// or in a class list is not mistaken for real usage.
function stripNonCode(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
}

function importedNames(source) {
  const names = new Set();
  for (const match of source.matchAll(/import\s+([\s\S]*?)\s+from\s+['"][^'"]+['"]/g)) {
    for (const part of match[1].replace(/[{}]/g, ',').split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name && name !== '*') names.add(name);
    }
  }
  return names;
}

const problems = [];
for (const file of sourceFiles(ROOT)) {
  const source = fs.readFileSync(file, 'utf8');
  const code = stripNonCode(source);
  const imported = importedNames(source);

  for (const [pkg, names] of Object.entries(REQUIRED)) {
    for (const name of names) {
      // `motion` is only ever used as `motion.div`, so require the dot to avoid
      // matching unrelated local variables.
      const used = name === 'motion'
        ? /\bmotion\s*\./.test(code)
        : new RegExp(`\\b${name}\\s*[(<]`).test(code);
      if (!used) continue;
      if (imported.has(name)) continue;
      if (new RegExp(`React\\.${name}\\b`).test(code)) continue;
      problems.push(`${file}: uses "${name}" without importing it from "${pkg}"`);
    }
  }
}

if (problems.length) {
  console.error('Undefined identifiers found (these crash at render time, not at build time):\n');
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(`\n${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`check-undefined-imports: ${sourceFiles(ROOT).length} files clean.`);
