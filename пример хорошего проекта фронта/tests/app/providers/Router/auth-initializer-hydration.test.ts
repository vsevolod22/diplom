import fs from 'node:fs';
import path from 'node:path';

const authInitializerPath = path.resolve(process.cwd(), 'src/app/providers/Router/AuthInitializer.tsx');

describe('AuthInitializer hydration guard', () => {
  it('waits for persisted auth-store hydration before startup refresh logic', () => {
    const source = fs.readFileSync(authInitializerPath, 'utf8');

    expect(source).toContain('useAuthStore.persist.hasHydrated()');
    expect(source).toContain('useAuthStore.persist.onFinishHydration(() => {');
    expect(source).toContain('if (!isStoreHydrated) {');

    const hydrationGuardIndex = source.indexOf('if (!isStoreHydrated) {');
    const refreshCallIndex = source.indexOf('await postApiV1AuthTokenRefresh(');

    expect(hydrationGuardIndex).toBeGreaterThan(-1);
    expect(refreshCallIndex).toBeGreaterThan(-1);
    expect(hydrationGuardIndex).toBeLessThan(refreshCallIndex);
  });
});
