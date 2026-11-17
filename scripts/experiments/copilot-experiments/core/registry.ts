import { execFileSync } from 'node:child_process';

/**
 * Garante que os caminhos do pré-registro não têm mudança pendente e devolve o hash do
 * último commit que os tocou. `cwd` é opcional (padrão: diretório atual do processo).
 */
export function assertCleanForTest(paths: string[], cwd?: string): string {
  if (paths.length === 0) {
    throw new Error('nenhum caminho informado para verificar');
  }
  const status = execFileSync('git', ['status', '--porcelain', '--', ...paths], {
    cwd,
    encoding: 'utf8',
  });
  const dirty = status
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => line.slice(3));
  if (dirty.length > 0) {
    throw new Error(`mudanças não commitadas: ${dirty.join(', ')}`);
  }
  const hash = execFileSync('git', ['log', '-1', '--format=%H', '--', ...paths], {
    cwd,
    encoding: 'utf8',
  }).trim();
  if (hash === '') {
    throw new Error(`nenhum commit encontrado para: ${paths.join(', ')}`);
  }
  return hash;
}
