import {
  archiveAdminLink,
  createAdminLink,
  getAdminLinksRegistry,
  resetAdminLinksBoundaryOwner,
  updateAdminLink,
} from '@/features/admin/links/api';
import { adminLinksRegistryDefaultFilters } from '@/features/admin/links/schema';

describe('admin links temporary boundary owner', () => {
  beforeEach(() => {
    resetAdminLinksBoundaryOwner();
  });

  it('filters link entries by committed registry filters', async () => {
    const registry = await getAdminLinksRegistry({
      filters: {
        ...adminLinksRegistryDefaultFilters,
        section: 'support',
        visibility: 'internal',
      },
    });

    expect(registry.items).toHaveLength(1);
    expect(registry.items[0]?.section).toBe('support');
    expect(registry.items[0]?.visibility).toBe('internal');
  });

  it('creates and updates links through the explicit boundary owner', async () => {
    const createdLink = await createAdminLink({
      values: {
        title: 'Admin handbook',
        href: 'https://ops.autobrief.example/admin-handbook',
        description: 'Single entrypoint for operational runbooks and escalation defaults.',
        section: 'workspace',
        order: 12,
        visibility: 'internal',
      },
    });

    const updatedLink = await updateAdminLink({
      linkId: createdLink.id,
      values: {
        title: 'Admin handbook v2',
        href: 'https://ops.autobrief.example/admin-handbook-v2',
        description: 'Updated runbook with the latest escalation defaults.',
        section: 'analytics',
        order: 18,
        visibility: 'company',
      },
    });

    const registry = await getAdminLinksRegistry({
      filters: {
        ...adminLinksRegistryDefaultFilters,
        status: 'all',
        query: 'handbook v2',
      },
    });

    expect(updatedLink.title).toBe('Admin handbook v2');
    expect(updatedLink.section).toBe('analytics');
    expect(updatedLink.visibility).toBe('company');
    expect(registry.items.map((item) => item.id)).toContain(createdLink.id);
  });

  it('archives entries without removing them from the registry contract', async () => {
    const archivedLink = await archiveAdminLink({ linkId: '7d38f64d-a17c-42f5-bd36-8dd9f6262ce1' });

    const activeRegistry = await getAdminLinksRegistry({
      filters: adminLinksRegistryDefaultFilters,
    });
    const archivedRegistry = await getAdminLinksRegistry({
      filters: {
        ...adminLinksRegistryDefaultFilters,
        status: 'archived',
      },
    });

    expect(archivedLink.status).toBe('archived');
    expect(activeRegistry.items.map((item) => item.id)).not.toContain(archivedLink.id);
    expect(archivedRegistry.items.map((item) => item.id)).toContain(archivedLink.id);
  });
});
