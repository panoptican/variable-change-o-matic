import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const directory = await mkdtemp(join(tmpdir(), 'variable-merge-tests-'));
try {
  const outfile = join(directory, 'merge-safety.test.cjs');
  await build({ entryPoints: ['tests/merge-safety.test.ts'], outfile, bundle: true, platform: 'node', format: 'cjs', sourcemap: 'inline' });
  const result = spawnSync(process.execPath, ['--test', outfile], { stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
} finally {
  await rm(directory, { recursive: true, force: true });
}
