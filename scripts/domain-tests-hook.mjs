// Runs the domain tests when an agent edit touched a file under src/domain.
import { spawnSync } from 'node:child_process';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

if (/src(\\\\|\\|\/)+domain(\\\\|\\|\/)/.test(raw)) {
  const r = spawnSync('npx vitest run src/domain', { stdio: 'inherit', shell: true });
  process.exit(r.status ?? 1);
}
