import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';

interface ParticipantsManagerUiConfig {
  currentUserId: string | null;
  isAddingParticipant: boolean;
  isToolbarLoading: boolean;
}

interface ParticipantsToolbarFlowState {
  query: string;
  isOpen: boolean;
  isPrefetching: boolean;
  hasPrefetchError: boolean;
}

interface ParticipantsManagerStoreState {
  ui: ParticipantsManagerUiConfig;
  toolbar: ParticipantsToolbarFlowState;
  setUiConfig: (nextConfig: Partial<ParticipantsManagerUiConfig>) => void;
  setToolbarQuery: (query: string) => void;
  setToolbarOpen: (isOpen: boolean) => void;
  startPrefetch: () => void;
  finishPrefetch: (hasError: boolean) => void;
  setToolbarQueryAndOpen: (query: string, isOpen: boolean) => void;
  resetToolbar: () => void;
}

type ParticipantsManagerStore = StoreApi<ParticipantsManagerStoreState>;

const DEFAULT_UI_CONFIG: ParticipantsManagerUiConfig = {
  currentUserId: null,
  isAddingParticipant: false,
  isToolbarLoading: false,
};

const DEFAULT_TOOLBAR_STATE: ParticipantsToolbarFlowState = {
  query: '',
  isOpen: false,
  isPrefetching: false,
  hasPrefetchError: false,
};

const ParticipantsManagerStoreContext = createContext<ParticipantsManagerStore | null>(null);

const createParticipantsManagerStore = (
  initialUiConfig?: Partial<ParticipantsManagerUiConfig>,
): ParticipantsManagerStore => {
  return createStore<ParticipantsManagerStoreState>((set) => ({
    ui: {
      ...DEFAULT_UI_CONFIG,
      ...initialUiConfig,
    },
    toolbar: DEFAULT_TOOLBAR_STATE,
    setUiConfig: (nextConfig) => {
      set((state) => ({
        ui: {
          ...state.ui,
          ...nextConfig,
        },
      }));
    },
    setToolbarQuery: (query) => {
      set((state) => ({
        toolbar: {
          ...state.toolbar,
          query,
        },
      }));
    },
    setToolbarOpen: (isOpen) => {
      set((state) => ({
        toolbar: {
          ...state.toolbar,
          isOpen,
        },
      }));
    },
    startPrefetch: () => {
      set((state) => ({
        toolbar: {
          ...state.toolbar,
          isPrefetching: true,
          hasPrefetchError: false,
        },
      }));
    },
    finishPrefetch: (hasPrefetchError) => {
      set((state) => ({
        toolbar: {
          ...state.toolbar,
          isPrefetching: false,
          hasPrefetchError,
        },
      }));
    },
    setToolbarQueryAndOpen: (query, isOpen) => {
      set((state) => ({
        toolbar: {
          ...state.toolbar,
          query,
          isOpen,
        },
      }));
    },
    resetToolbar: () => {
      set((state) => ({
        toolbar: {
          ...DEFAULT_TOOLBAR_STATE,
          isOpen: state.toolbar.isOpen,
        },
      }));
    },
  }));
};

interface ParticipantsManagerStoreProviderProps {
  children: ReactNode;
  uiConfig?: Partial<ParticipantsManagerUiConfig>;
}

export const ParticipantsManagerStoreProvider = ({
  children,
  uiConfig,
}: ParticipantsManagerStoreProviderProps) => {
  const storeRef = useRef<ParticipantsManagerStore | null>(null);

  if (storeRef.current === null) {
    storeRef.current = createParticipantsManagerStore(uiConfig);
  }

  useEffect(() => {
    storeRef.current?.getState().setUiConfig(uiConfig ?? DEFAULT_UI_CONFIG);
  }, [uiConfig]);

  return (
    <ParticipantsManagerStoreContext.Provider value={storeRef.current}>
      {children}
    </ParticipantsManagerStoreContext.Provider>
  );
};

const useParticipantsManagerStoreContext = (): ParticipantsManagerStore => {
  const store = useContext(ParticipantsManagerStoreContext);

  if (!store) {
    throw new Error('useParticipantsManagerStore must be used within ParticipantsManagerStoreProvider.');
  }

  return store;
};

export const useParticipantsManagerStore = <T,>(
  selector: (state: ParticipantsManagerStoreState) => T,
): T => {
  const store = useParticipantsManagerStoreContext();
  return useStore(store, selector);
};
