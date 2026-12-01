/**
 * Varredura de segredos nos arquivos versionados (roda no CI e antes de releases).
 * Falha se encontrar algo com cara de chave de API, token ou chave privada.
 * Uso: npm run audit:secrets
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const PATTERNS = [
  ['Anthropic', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenRouter', /sk-or-v1-[A-Za-z0-9]{20,}/],
  ['OpenAI', /sk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['Google', /AIza[0-9A-Za-z_-]{35}/],
  ['GitHub', /gh[pousr]_[A-Za-z0-9]{36,}/],
  ['Slack', /xox[abprs]-[A-Za-z0-9-]{10,}/],
  ['AWS', /AKIA[0-9A-Z]{16}/],
  ['Chave privada', /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/],
];
const ALLOW = [/tests\/unit\//, /scripts\/scan-secrets\.mjs$/, /src\/main\/core\/redact\.ts$/, /package-lock\.json$/];

let files;
try {
  files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
} catch {
  console.error('Execute dentro do repositório git.');
  process.exit(2);
}
const findings = [];
for (const f of files) {
  if (ALLOW.some((r) => r.test(f))) continue;
  let st;
  try {
    st = statSync(f);
  } catch {
    continue;
  }
  if (st.size > 2_000_000) continue;
  const text = readFileSync(f, 'utf8');
  if (text.includes('\u0000')) continue;
  text.split('\n').forEach((line, i) => {
    for (const [name, re] of PATTERNS) if (re.test(line)) findings.push(`${f}:${i + 1} — possível segredo (${name})`);
  });
  if (/(^|\/)\.env(\.|$)/.test(f) && !f.endsWith('.env.example')) findings.push(`${f} — arquivo .env versionado`);
}
if (findings.length) {
  console.error(`✗ ${findings.length} possível(is) segredo(s) encontrado(s):\n${findings.join('\n')}`);
  process.exit(1);
}
console.log(`✓ Nenhum segredo encontrado em ${files.length} arquivos versionados.`);
