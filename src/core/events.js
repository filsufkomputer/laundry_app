/**
 * Lightweight Pub/Sub EventBus to decouple feature modules.
 */
const listeners = new Map();

export const eventBus = {
  on(eventName, handler) {
    if (!listeners.has(eventName)) {
      listeners.set(eventName, new Set());
    }
    listeners.get(eventName).add(handler);
    return () => this.off(eventName, handler);
  },

  off(eventName, handler) {
    const handlers = listeners.get(eventName);
    if (handlers) {
      handlers.delete(handler);
    }
  },

  emit(eventName, payload) {
    const handlers = listeners.get(eventName);
    if (!handlers) return;
    handlers.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[EventBus] Error in listener for "${eventName}":`, err);
      }
    });
  },
};
