import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { basePath } from './basePath';

describe('basePath', () => {
  it('is the root when no repository is known (local development)', () => {
    expect(basePath(undefined)).toBe('/');
  });
  it('is the repository name for a project site', () => {
    expect(basePath('owner/partner')).toBe('/partner/');
  });
  it('is the root for an owner.github.io repository', () => {
    expect(basePath('Owner/owner.github.io')).toBe('/');
  });
  it('lets a custom domain override the repository path', () => {
    expect(basePath('owner/partner', '/')).toBe('/');
    expect(basePath('owner/partner', 'app')).toBe('/app/');
  });
  it('always starts and ends with a slash', async () => {
    const name = fc.stringMatching(/^[A-Za-z0-9._-]{1,30}$/);
    await fc.assert(
      fc.property(name, name, (owner, repo) => {
        expect(basePath(`${owner}/${repo}`)).toMatch(/^\/(.+\/)?$/);
      }),
    );
  });
});
