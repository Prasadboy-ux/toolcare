import { describe, expect, it } from 'vitest';
import { isActivePath } from './nav-active';

describe('isActivePath', () => {
  it('matches the exact path and nested pages', () => {
    expect(isActivePath('/equipment', '/equipment')).toBe(true);
    expect(isActivePath('/equipment/123', '/equipment')).toBe(true);
    expect(isActivePath('/equipment/123/edit', '/equipment')).toBe(true);
  });

  it('does not match a sibling that merely shares a prefix', () => {
    expect(isActivePath('/equipment-types', '/equipment')).toBe(false);
    expect(isActivePath('/calibrations/due', '/calibrations/due')).toBe(true);
    expect(isActivePath('/calibrations/1', '/calibrations/due')).toBe(false);
  });

  it('handles the root path', () => {
    expect(isActivePath('/', '/')).toBe(true);
    expect(isActivePath('/dashboard', '/')).toBe(false);
  });

  it('supports exact matching for parent overview routes alongside sibling sub-routes', () => {
    expect(isActivePath('/admin', '/admin', true)).toBe(true);
    expect(isActivePath('/admin/users', '/admin', true)).toBe(false);
    expect(isActivePath('/documents', '/documents', true)).toBe(true);
    expect(isActivePath('/documents/controlled', '/documents', true)).toBe(false);
  });
});
