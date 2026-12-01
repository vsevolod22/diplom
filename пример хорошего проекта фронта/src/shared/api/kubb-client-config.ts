import type { Client, RequestConfig } from '@/shared/api/request-client';
import { kubbAuthRequestClient, kubbPublicRequestClient } from '@/shared/api/request-client';

type KubbClientConfig = Partial<RequestConfig> & { client?: Client };
type KubbHookClientOptions = {
  client: KubbClientConfig;
};

export const kubbAuthClientConfig = {
  client: kubbAuthRequestClient,
} satisfies KubbClientConfig;

export const kubbAuthHookClientOptions = {
  client: kubbAuthClientConfig,
} satisfies KubbHookClientOptions;

export const kubbPublicClientConfig = {
  client: kubbPublicRequestClient,
} satisfies KubbClientConfig;

export const kubbPublicHookClientOptions = {
  client: kubbPublicClientConfig,
} satisfies KubbHookClientOptions;
