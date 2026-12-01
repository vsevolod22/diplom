import { useEffect, useRef, useState } from 'react';

import { Response } from '@/shared/ui/Response/Response';

const ANIMATION_TEXT_LENGTH_LIMIT = 4000;
const animatedMessageRegistry = new Set<string>();

interface AnimatedAssistantTextProps {
  text: string;
  className?: string;
  messageId: string;
  onProgress?: () => void;
  shouldAnimate?: boolean;
}

export const AnimatedAssistantText = ({
  text,
  className,
  messageId,
  onProgress,
  shouldAnimate = true,
}: AnimatedAssistantTextProps) => {
  const initialAnimated = !shouldAnimate || animatedMessageRegistry.has(messageId);
  const [visible, setVisible] = useState(initialAnimated ? text : '');
  const visibleRef = useRef(initialAnimated ? text : '');

  useEffect(() => {
    if (typeof window === 'undefined') {
      setVisible(text);
      visibleRef.current = text;
      return;
    }

    if (!text) {
      setVisible('');
      visibleRef.current = '';
      return;
    }

    if (!shouldAnimate || animatedMessageRegistry.has(messageId)) {
      setVisible(text);
      visibleRef.current = text;
      return;
    }

    const canAnimate = Boolean(text) && text.length <= ANIMATION_TEXT_LENGTH_LIMIT;
    if (!canAnimate) {
      setVisible(text);
      visibleRef.current = text;
      animatedMessageRegistry.add(messageId);
      return;
    }

    setVisible('');
    visibleRef.current = '';

    let index = 0;
    const chunk = Math.max(1, Math.ceil(text.length / 600));
    const step = Math.max(14, Math.min(28, Math.round(5020 / Math.max(text.length, 200))));
    const interval = window.setInterval(() => {
      index = Math.min(text.length, index + chunk);
      const nextVisible = text.slice(0, index);
      if (nextVisible !== visibleRef.current) {
        visibleRef.current = nextVisible;
        setVisible(nextVisible);
        onProgress?.();
      }
      if (index >= text.length) {
        window.clearInterval(interval);
        animatedMessageRegistry.add(messageId);
      }
    }, step);

    return () => window.clearInterval(interval);
  }, [messageId, onProgress, shouldAnimate, text]);

  if (!text) {
    return null;
  }

  return <Response className={className}>{visible}</Response>;
};
