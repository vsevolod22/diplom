import assert from 'node:assert/strict';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import test from 'node:test';
import { GitHubChatController } from '../../github/github-chat.controller.js';
import type { BrowserIdentity } from '../browser-identity.js';
import { LlmController } from '../llm.controller.js';
import type { LlmService } from '../llm.service.js';
import { TranslationController } from '../translation.controller.js';

for (const route of ['chat', 'githubHistory', 'translation'] as const) {
  for (const failRelease of [false, true]) {
    test(`${route}: detach HTTP listeners after ${failRelease ? 'a throwing' : 'a successful'} release`, async () => {
      const request = new IncomingMessage(new Socket());
      const response = new ServerResponse(request);
      const failure = new Error('test release');
      const other = () => {};
      request.on('aborted', other);
      response.on('close', other);
      const originalRequest = request.listeners('aborted');
      const originalResponse = response.listeners('close');
      let caller: AbortSignal | undefined;
      let releases = 0;
      const endpoint = () => ({
        async generate(_request: IncomingMessage, _id: string, _body: unknown, signal: AbortSignal) {
          caller = signal;

          return {
            value: {},
            write: (publish: () => void) => publish(),
            release() {
              releases++;
              assert.equal(response.writableEnded, true);
              assert.equal(request.listenerCount('aborted'), originalRequest.length + 1);
              assert.equal(response.listenerCount('close'), originalResponse.length + 1);

              if (failRelease) {
                throw failure;
              }
            },
          };
        },
      });
      const service = {
        history: endpoint,
        githubHistory: endpoint,
        translation: endpoint,
      } as unknown as LlmService;
      const args = [request, response, 'test', {}] as const;
      const dispatch = {
        chat: () => new LlmController({} as BrowserIdentity, service).chat(...args),
        githubHistory: () => new GitHubChatController(service).chat(...args),
        translation: () => new TranslationController(service).translate(...args),
      };

      if (failRelease) {
        await assert.rejects(dispatch[route](), (error) => error === failure);
      } else {
        await dispatch[route]();
      }

      assert.equal(releases, 1);
      assert.deepEqual(request.listeners('aborted'), originalRequest);
      assert.deepEqual(response.listeners('close'), originalResponse);
      request.emit('aborted');
      response.emit('close');
      assert.equal(caller?.aborted, false);
    });
  }
}
