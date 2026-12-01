'use client';

import * as React from 'react';

import { ROOT_NAME } from './constants';
import type { Direction, MediaPlayerContextValue } from './types';

export const DirectionContext = React.createContext<Direction | undefined>(undefined);

export function useDirection(dirProp?: Direction): Direction {
  const contextDir = React.useContext(DirectionContext);
  return dirProp ?? contextDir ?? 'ltr';
}

export const MediaPlayerContext = React.createContext<MediaPlayerContextValue | null>(null);

export function useMediaPlayerContext(consumerName: string) {
  const context = React.useContext(MediaPlayerContext);
  if (!context) {
    throw new Error(`\`${consumerName}\` must be used within \`${ROOT_NAME}\``);
  }
  return context;
}
