import type { ColumnDef, Table as TanstackTable } from '@tanstack/react-table';

import type { MaybePromise } from './participants-toolbar.types';
import type { Participant, ParticipantSuggestion, ParticipantsColumnsConfig } from './types';

export interface ParticipantsListProps {
  table: TanstackTable<Participant>;
  tableColumnsLength: number;
  isLoading: boolean;
}

export interface ParticipantsManagerProps {
  title?: string;
  description?: string;
  badge?: {
    text: string;
  };
  participants: Participant[];
  isLoading?: boolean;
  columnsConfig?: ParticipantsColumnsConfig;
  columns?: ColumnDef<Participant>[];
  className?: string;
  withBorder?: boolean;
  toolbar:
    | {
        kind: 'hidden';
      }
    | {
        kind: 'visible';
        searchPlaceholder?: string;
        onSearch: (query: string) => MaybePromise<ParticipantSuggestion[]>;
        onAddParticipant: (candidate: ParticipantSuggestion) => MaybePromise<void>;
        currentUserId?: string | null;
        isLoading?: boolean;
        isAdding?: boolean;
      };
  removal?:
    | {
        kind: 'disabled';
      }
    | {
        kind: 'enabled';
        onRemoveParticipant: (id: string) => MaybePromise<void>;
        isRemoveDisabled?: (participant: Participant) => boolean;
        pendingParticipantId?: string | null;
      };
}
