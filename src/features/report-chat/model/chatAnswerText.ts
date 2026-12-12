// Older Luna responses sometimes end in an empty Markdown reference.
// Keep the stored reply and the verified source cards intact.
export function chatAnswerText(text: string) {
  const footer = /\s+(?:Ссылка|Вывод основан на находке сканера):\s*`\.`\.?\s*$/u;
  return text.replace(footer, '') || text;
}
