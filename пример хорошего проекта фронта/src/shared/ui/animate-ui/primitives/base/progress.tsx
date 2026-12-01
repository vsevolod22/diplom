'use client';

import * as React from 'react';
import { Progress as ProgressPrimitives } from '@base-ui-components/react/progress';
import { motion } from 'motion/react';

import {
  CountingNumber,
  type CountingNumberProps,
} from '@/shared/ui/animate-ui/primitives/texts/counting-number';
import { getStrictContext } from '@/shared/utils/get-strict-context';

type ProgressContextType = {
  value: number;
};

const DEFAULT_INDICATOR_TRANSITION = {
  type: 'spring',
  stiffness: 100,
  damping: 30,
} as const;

const DEFAULT_VALUE_TRANSITION = {
  stiffness: 80,
  damping: 20,
} as const;

const [ProgressProvider, useProgress] =
  getStrictContext<ProgressContextType>('ProgressContext');

type ProgressProps = React.ComponentProps<typeof ProgressPrimitives.Root>;

const Progress = (props: ProgressProps) => {
  return (
    <ProgressProvider value={{ value: props.value ?? 0 }}>
      <ProgressPrimitives.Root data-slot="progress" {...props} />
    </ProgressProvider>
  );
};

type ProgressIndicatorProps = React.ComponentProps<
  typeof MotionProgressIndicator
>;

const MotionProgressIndicator = motion.create(ProgressPrimitives.Indicator);

function ProgressIndicator({
  transition = DEFAULT_INDICATOR_TRANSITION,
  initial = false,
  ...props
}: ProgressIndicatorProps) {
  const { value } = useProgress();
  const width = `${value}%`;
  const animate = React.useMemo(() => ({ width }), [width]);

  return (
    <MotionProgressIndicator
      data-slot="progress-indicator"
      animate={animate}
      transition={transition}
      initial={initial}
      {...props}
    />
  );
}

type ProgressTrackProps = React.ComponentProps<typeof ProgressPrimitives.Track>;

function ProgressTrack(props: ProgressTrackProps) {
  return <ProgressPrimitives.Track data-slot="progress-track" {...props} />;
}

type ProgressLabelProps = React.ComponentProps<typeof ProgressPrimitives.Label>;

function ProgressLabel(props: ProgressLabelProps) {
  return <ProgressPrimitives.Label data-slot="progress-label" {...props} />;
}

type ProgressValueProps = Omit<
  React.ComponentProps<typeof ProgressPrimitives.Value>,
  'render'
> &
  Omit<CountingNumberProps, 'number'>;

function ProgressValue({
  transition = DEFAULT_VALUE_TRANSITION,
  ...props
}: ProgressValueProps) {
  const { value } = useProgress();

  return (
    <ProgressPrimitives.Value
      data-slot="progress-value"
      render={
        <CountingNumber
          number={value ?? 0}
          transition={transition}
          {...props}
        />
      }
    />
  );
}

export {
  Progress,
  ProgressIndicator,
  ProgressTrack,
  ProgressLabel,
  ProgressValue,
  useProgress,
  type ProgressProps,
  type ProgressIndicatorProps,
  type ProgressTrackProps,
  type ProgressLabelProps,
  type ProgressValueProps,
  type ProgressContextType,
};
