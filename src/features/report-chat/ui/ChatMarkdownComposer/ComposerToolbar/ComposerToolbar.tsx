import type { RefObject } from 'react';
import { Bold, Italic, List, ListOrdered, Code, Braces, Heading2 } from 'lucide-react';
import { readActiveFormats, type Format } from '../composerFormatting';
import type { ChatEditor } from '../useChatEditor';

const tools = [
  { format: 'bold', label: 'Жирный текст', icon: Bold },
  { format: 'italic', label: 'Курсив', icon: Italic },
  { format: 'heading', label: 'Заголовок', icon: Heading2 },
  { format: 'bulletListItem', label: 'Список', icon: List },
  { format: 'numberedListItem', label: 'Нумерованный список', icon: ListOrdered },
  { format: 'code', label: 'Код в строке', icon: Code },
  { format: 'codeBlock', label: 'Блок кода', icon: Braces },
] as const;

type ToolbarProps = {
  toolbar: RefObject<HTMLDivElement | null>;
  editor: ChatEditor;
  disabled?: boolean;
  format: (kind: Format) => void;
};

export function ComposerToolbar({ toolbar, editor, disabled, format }: ToolbarProps) {
  const active = readActiveFormats(editor);

  return (
    <div
      ref={toolbar}
      className="scan-chat-editor__toolbar"
      role="group"
      aria-label="Форматирование Markdown"
      aria-description="Alt+F10 — к форматированию; Escape — обратно к тексту."
    >
      <div className="scan-chat-editor__tools">
        {tools.map(({ format: kind, label, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active(kind)}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => format(kind)}
          >
            <Icon size={16} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
