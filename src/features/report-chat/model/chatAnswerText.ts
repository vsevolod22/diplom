import { sameChatBinding, type ChatContext, type ChatSource } from '@/shared/api/scans/llmChatContract';

// Keep scanner facts separate from generated Markdown, including when copying.
export function citedChatFacts(sources: ChatSource[], current: ChatContext) {
  const facts: string[] = [];
  for (const source of sources) {
    if (!sameChatBinding(source, current)) {
      continue;
    }

    const row = source.finding;

    if ('classification' in row) {
      const user = row.classification === 'DEFAULT_ROOT' ? 'USER не задан' : 'в USER указан UID 0';
      facts.push(`Метаданные образа: ${user}. Права запущенного процесса не проверялись.`);
    } else if (row.check === 'vuln' && row.packageName && row.installedVersion) {
      const id = 'advisoryId' in row ? row.advisoryId : row.cveId;
      const fixes = row.fixedVersion ?? ('fixedVersions' in row ? row.fixedVersions?.join(', ') : undefined);
      facts.push(
        `${id} · ${row.packageName}@${row.installedVersion} · исправление: ${fixes || 'не указано'}`,
      );
    }
  }

  return [...new Set(facts)];
}

// Older Luna responses sometimes end in an empty Markdown reference.
// Keep the stored reply and the verified source cards intact.
export function chatAnswerText(text: string) {
  const footer = /\s+(?:Ссылка|Вывод основан на находке сканера):\s*`\.`\.?\s*$/u;

  return text.replace(footer, '') || text;
}
