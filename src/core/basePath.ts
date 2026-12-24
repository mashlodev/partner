/** The path GitHub Pages serves a repository from: "/repo/", or "/" for owner.github.io. */
export function basePath(repository: string | undefined, override?: string): string {
  if (override) return `/${override.replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
  const [owner, repo] = (repository ?? '').split('/');
  if (!owner || !repo) return '/';
  return repo.toLowerCase() === `${owner.toLowerCase()}.github.io` ? '/' : `/${repo}/`;
}
