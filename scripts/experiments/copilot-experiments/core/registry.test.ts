import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertCleanForTest } from './registry';

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=tester', '-c', 'user.email=tester@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8' },
  );
}

describe('assertCleanForTest', () => {
  let repo: string;

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'copilot-registry-'));
    git(repo, 'init');
    writeFileSync(join(repo, 'oracle.md'), 'v1\n');
    git(repo, 'add', 'oracle.md');
    git(repo, 'commit', '-m', 'prereg');
  });

  afterEach(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  it('devolve o hash do último commit quando está limpo', () => {
    const expected = git(repo, 'log', '-1', '--format=%H', '--', 'oracle.md').trim();
    expect(assertCleanForTest(['oracle.md'], repo)).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{40}$/);
  });

  it('lança erro com arquivo modificado', () => {
    writeFileSync(join(repo, 'oracle.md'), 'v2\n');
    expect(() => assertCleanForTest(['oracle.md'], repo)).toThrow(/mudanças não commitadas: oracle\.md/);
  });

  it('lança erro com arquivo novo não rastreado dentro dos caminhos', () => {
    writeFileSync(join(repo, 'adversarial.json'), '[]');
    expect(() => assertCleanForTest(['oracle.md', 'adversarial.json'], repo)).toThrow(
      /mudanças não commitadas: adversarial\.json/,
    );
  });

  it('ignora mudanças fora dos caminhos verificados', () => {
    writeFileSync(join(repo, 'outro.txt'), 'x');
    expect(() => assertCleanForTest(['oracle.md'], repo)).not.toThrow();
  });
});
