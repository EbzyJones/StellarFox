/**
 * WebSocketStore — Real-time WebSocket data and connection state
 * Manages WebSocket connection, subscriptions, and real-time data updates.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

export type WebSocketEventType = 'price_update' | 'market_update' | 'transaction' | 'notification';

export interface WebSocketMessage {
  type: WebSocketEventType;
  data: Record<string, unknown>;
  timestamp: number;
}

export interface WebSocketState {
  // Connection state
  isConnected: boolean;
  isConnecting: boolean;
  connectionAttempts: number;
  lastDisconnectReason?: string;

  // Active subscriptions
  subscriptions: Set<string>;

  // Real-time data cache
  priceUpdates: Record<string, number>; // Asset -> Latest price
  marketUpdates: Record<string, unknown>; // Market ID -> Market data
  recentEvents: WebSocketMessage[]; // Last N events

  // Error state
  error: string | null;

  // Actions
  setIsConnected: (connected: boolean) => void;
  setIsConnecting: (connecting: boolean) => void;
  setConnectionAttempts: (attempts: number) => void;
  setLastDisconnectReason: (reason?: string) => void;

  // Subscriptions
  subscribe: (channel: string) => void;
  unsubscribe: (channel: string) => void;
  clearSubscriptions: () => void;

  // Real-time data
  updatePrice: (asset: string, price: number) => void;
  updateMarket: (marketId: string, data: unknown) => void;
  addEvent: (event: WebSocketMessage) => void;
  clearRecentEvents: () => void;

  // Error handling
  setError: (error: string | null) => void;
  reset: () => void;
}

const MAX_RECENT_EVENTS = 50;

export const useWebSocketStore = create<WebSocketState>()(
  devtools(
    (set) => ({
      // Initial state
      isConnected: false,
      isConnecting: false,
      connectionAttempts: 0,
      lastDisconnectReason: undefined,
      subscriptions: new Set(),
      priceUpdates: {},
      marketUpdates: {},
      recentEvents: [],
      error: null,

      // Connection state
      setIsConnected: (connected) => set({ isConnected: connected }),
      setIsConnecting: (connecting) => set({ isConnecting: connecting }),
      setConnectionAttempts: (attempts) => set({ connectionAttempts: attempts }),
      setLastDisconnectReason: (reason) => set({ lastDisconnectReason: reason }),

      // Subscriptions
      subscribe: (channel) =>
        set((state) => {
          const newSubs = new Set(state.subscriptions);
          newSubs.add(channel);
          return { subscriptions: newSubs };
        }),

      unsubscribe: (channel) =>
        set((state) => {
          const newSubs = new Set(state.subscriptions);
          newSubs.delete(channel);
          return { subscriptions: newSubs };
        }),

      clearSubscriptions: () => set({ subscriptions: new Set() }),

      // Real-time data updates
      updatePrice: (asset, price) =>
        set((state) => ({
          priceUpdates: {
            ...state.priceUpdates,
            [asset]: price,
          },
        })),

      updateMarket: (marketId, data) =>
        set((state) => ({
          marketUpdates: {
            ...state.marketUpdates,
            [marketId]: data,
          },
        })),

      addEvent: (event) =>
        set((state) => ({
          recentEvents: [event, ...state.recentEvents].slice(0, MAX_RECENT_EVENTS),
        })),

      clearRecentEvents: () => set({ recentEvents: [] }),

      // Error handling
      setError: (error) => set({ error }),

      // Reset to initial state
      reset: () =>
        set({
          isConnected: false,
          isConnecting: false,
          connectionAttempts: 0,
          lastDisconnectReason: undefined,
          subscriptions: new Set(),
          priceUpdates: {},
          marketUpdates: {},
          recentEvents: [],
          error: null,
        }),
    }),
    { name: 'WebSocketStore' }
  )
);

/**
 * Memoized selector: Get active subscriptions as array
 */
export const selectActiveSubscriptions = (state: WebSocketState): string[] => {
  return Array.from(state.subscriptions);
};

/**
 * Memoized selector: Get current price for asset
 */
export const selectAssetPrice =
  (asset: string) =>
  (state: WebSocketState): number | undefined => {
    return state.priceUpdates[asset];
  };

/**
 * Memoized selector: Get WebSocket connection status
 */
export const selectConnectionStatus = (state: WebSocketState) => ({
  isConnected: state.isConnected,
  isConnecting: state.isConnecting,
  hasError: !!state.error,
  lastDisconnectReason: state.lastDisconnectReason,
});

/**
 * Memoized selector: Get recent events filtered by type
 */
export const selectRecentEventsByType =
  (type: WebSocketEventType) =>
  (state: WebSocketState): WebSocketMessage[] => {
    return state.recentEvents.filter((e) => e.type === type);
  };
