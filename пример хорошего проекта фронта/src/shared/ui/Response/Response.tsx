import { memo, type ComponentProps, type HTMLAttributes, type ReactNode } from 'react';
import { Streamdown } from 'streamdown';

import { cn } from '@/shared/utils';

type ResponseProps = ComponentProps<typeof Streamdown>;

type StreamdownCodeNode = {
  position?: {
    start?: { line?: number };
    end?: { line?: number };
  };
};

type StreamdownCodeProps = HTMLAttributes<HTMLElement> & {
  node?: StreamdownCodeNode;
  children?: ReactNode;
};

const codeLanguagePattern = /language-([^\s]+)/;

const flattenTextContent = (children: ReactNode): string => {
  if (typeof children === 'string') {
    return children;
  }

  if (typeof children === 'number') {
    return String(children);
  }

  if (Array.isArray(children)) {
    return children.map(flattenTextContent).join('');
  }

  return '';
};

const isBlockCode = ({ className, node, children }: StreamdownCodeProps) => {
  if (typeof className === 'string' && codeLanguagePattern.test(className)) {
    return true;
  }

  const startLine = node?.position?.start?.line;
  const endLine = node?.position?.end?.line;

  if (typeof startLine === 'number' && typeof endLine === 'number' && endLine > startLine) {
    return true;
  }

  return flattenTextContent(children).includes('\n');
};

const PlainMarkdownCode = ({ className, children, node, ...props }: StreamdownCodeProps) => {
  if (!isBlockCode({ className, children, node })) {
    return (
      <code
        className={cn('rounded bg-muted px-1.5 py-0.5 font-mono text-sm', className)}
        {...props}
      >
        {children}
      </code>
    );
  }

  const language = className?.match(codeLanguagePattern)?.[1] ?? null;
  const content = flattenTextContent(children).replace(/\n$/, '');

  return (
    <div
      className="my-4 w-full overflow-hidden rounded-xl border border-border"
      data-language={language ?? undefined}
      data-streamdown="code-block"
    >
      {language ? (
        <div
          className="flex items-center justify-between bg-muted/80 p-3 text-muted-foreground text-xs"
          data-language={language}
          data-streamdown="code-block-header"
        >
          <span className="ml-1 font-mono lowercase">{language}</span>
        </div>
      ) : null}
      <pre
        className={cn('overflow-x-auto p-4 text-sm', language && 'border-border border-t')}
        data-language={language ?? undefined}
        data-streamdown="code-block-body"
      >
        <code className="font-mono">{content}</code>
      </pre>
    </div>
  );
};

/**
 * Рендерит markdown-ответ через `Streamdown` и мемоизирует его по `children`.
 * Принимает props markdown-компонента и возвращает JSX ответа.
 */
export const Response = memo(
  ({ className, components, ...props }: ResponseProps) => (
    <Streamdown
      className={cn('size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0', className)}
      components={{
        ...components,
        code: PlainMarkdownCode,
      }}
      {...props}
    />
  ),
  (prevProps, nextProps) => prevProps.children === nextProps.children,
);

Response.displayName = 'Response';
