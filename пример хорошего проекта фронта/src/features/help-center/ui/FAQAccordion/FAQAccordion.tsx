import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/shared/ui/Accordion/Accordion';
import { useTranslation } from 'react-i18next';
import type { HelpCenterFaq } from '../../model/types/help-center';

interface FAQAccordionProps {
  items?: HelpCenterFaq[];
}

/**
 * Выводит список FAQ в виде аккордеона и пустое состояние.
 * @param items Список вопросов и ответов для отображения.
 * @returns Аккордеон Radix с множественным раскрытием или заглушку.
 */
export const FAQAccordion = ({ items = []}: FAQAccordionProps) => {
  const { t } = useTranslation('help-center');

  if (!items.length) {
    return (
      <div className="rounded-2xl border border-fill-quaternary/70 border-dashed bg-fill-secondary/40 px-6 py-10 text-center text-text-secondary">
        {t('faq.empty')}
      </div>
    );
  }

  return (
    <Accordion type="multiple" className="flex flex-col gap-3">
      {items.map((item) => (
        <AccordionItem
          key={item.id}
          value={item.id}
          className="overflow-hidden rounded-xl border border-transparent bg-fill-secondary light:bg-white text-left"
        >
          <AccordionTrigger className="p-4 text-left hover:no-underline font-semibold text-sm text-text-tertiary leading-5 data-[state=open]:text-text-tertiary sm:text-base sm:leading-6 [&>svg]:text-foreground">
            {item.question}
          </AccordionTrigger>
          <AccordionContent className="px-4 font-medium text-sm leading-6 whitespace-pre-line">
            {item.answer}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
};
