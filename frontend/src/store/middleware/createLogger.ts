/**
 * Logger Middleware — Track all state changes
 * Logs action names and state deltas for debugging.
 */

import { StateCreator } from 'zustand';

export type LoggerMiddleware = <T extends Record<string, unknown>>(
  config: StateCreator<T>,
  name: string
) => StateCreator<T>;

export const createLoggerMiddleware: LoggerMiddleware =
  (config, name) => (set, get, api) =>
    config(
      (...args) => {
        const prevState = get();
        set(...args);
        const nextState = get();

        // Compare and log differences
        const changes = Object.keys(nextState).reduce(
          (acc, key) => {
            if (prevState[key] !== nextState[key]) {
              acc[key] = {
                prev: prevState[key],
                next: nextState[key],
              };
            }
            return acc;
          },
          {} as Record<string, unknown>
        );

        if (Object.keys(changes).length > 0) {
          console.debug(`[${name}] State updated:`, changes);
        }
      },
      get,
      api
    );
