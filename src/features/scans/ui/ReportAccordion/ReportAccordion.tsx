import type { ComponentProps } from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { ChevronDown } from 'lucide-react';
import { clsx } from 'clsx';
import '../../scan-journey-motion.css';
import './ReportAccordion.css';

// Adapted from shadcn/ui Accordion (21st.dev): Radix disclosure with a rotating icon.
export function ReportAccordion({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Root>) {
  return (
    <AccordionPrimitive.Root
      data-slot="accordion"
      className={clsx('scan-report-guide scan-journey-accordion', className)}
      {...props}
    />
  );
}

export function ReportAccordionItem({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={clsx('scan-report-guide__item', className)}
      {...props}
    />
  );
}

export function ReportAccordionTrigger({
  children,
  className,
  ...props
}: ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Header className="scan-report-guide__header">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={clsx('scan-report-guide__trigger', className)}
        {...props}
      >
        {children}
        <ChevronDown size={20} className="scan-report-guide__chevron" aria-hidden="true" />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );
}

export function ReportAccordionContent({
  children,
  className,
  ...props
}: ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <AccordionPrimitive.Content
      data-slot="accordion-content"
      className={clsx('scan-report-guide__content', className)}
      {...props}
    >
      <div className="scan-report-guide__content-inner">{children}</div>
    </AccordionPrimitive.Content>
  );
}
