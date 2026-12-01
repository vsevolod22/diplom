import type { ComponentProps, HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/shared/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui';

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: 'user' | 'assistant';
};

/**
 * Отрисовывает контейнер сообщения чата с вариациями для пользователя и ассистента.
 * Принимает сторону сообщения и свойства контейнера, возвращает JSX обертки сообщения.
 */
export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    className={cn(
      'group flex w-full items-end justify-end gap-2 py-4',
      from === 'user' ? 'is-user' : 'is-assistant flex-row-reverse justify-end',
      className,
    )}
    {...props}
  />
);

const messageContentVariants = cva('is-user:dark flex flex-col gap-2 overflow-hidden rounded-lg text-sm', {
  variants: {
    variant: {
      contained: [
        'max-w-[80%] px-4 py-3',
        'group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground',
        'group-[.is-assistant]:bg-secondary group-[.is-assistant]:text-foreground',
      ],
      flat: [
        'group-[.is-user]:max-w-[80%] group-[.is-user]:bg-secondary group-[.is-user]:px-4 group-[.is-user]:py-3 group-[.is-user]:text-foreground',
        'group-[.is-assistant]:text-foreground',
      ],
    },
  },
  defaultVariants: {
    variant: 'contained',
  },
});

export type MessageContentProps = HTMLAttributes<HTMLDivElement> &
  VariantProps<typeof messageContentVariants>;

/**
 * Отрисовывает визуальную оболочку содержимого сообщения с нужным variant.
 * Принимает children и настройки варианта, возвращает JSX блока контента.
 */
export const MessageContent = ({ children, className, variant, ...props }: MessageContentProps) => (
  <div className={cn(messageContentVariants({ variant, className }))} {...props}>
    {children}
  </div>
);

export type MessageAvatarProps = ComponentProps<typeof Avatar> & {
  src: string;
  name?: string;
};

/**
 * Показывает аватар автора сообщения с fallback по имени.
 * Принимает URL изображения и имя, возвращает JSX аватара для чата.
 */
export const MessageAvatar = ({ src, name, className, ...props }: MessageAvatarProps) => (
  <Avatar className={cn('ring-border size-8 ring-1', className)} {...props}>
    <AvatarImage alt="" className="mt-0 mb-0" src={src} />
    <AvatarFallback>{name?.slice(0, 2) || 'ME'}</AvatarFallback>
  </Avatar>
);
