import React, { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { Client } from '@stomp/stompjs';
import type { StompSubscription } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import {
  AUTH_TOKEN_REFRESHED_EVENT,
  getAuthToken,
  getStoredAccessToken,
} from '../api/client';
import { stripUrlFragmentForWebSocket, WEBSOCKET_ENABLED } from '../utils/sockJsUrl';

interface WebSocketContextType {
  subscribe: (destination: string, callback: (message: any) => void) => () => void;
  /** Send a message to a destination (e.g. /app/work-items/123/typing). Body will be JSON.stringified if object. */
  publish: (destination: string, body: string | object) => void;
  isConnected: boolean;
}

const WebSocketContext = createContext<WebSocketContextType | null>(null);

export const useWebSocket = () => {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error('useWebSocket must be used within a WebSocketProvider');
  }
  return context;
};

export const WebSocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isConnected, setIsConnected] = useState(false);
  const clientRef = useRef<Client | null>(null);
  const subscriptionsRef = useRef<{ [key: string]: ((message: any) => void)[] }>({});
  const brokerSubscriptionsRef = useRef<Record<string, StompSubscription>>({});
  const disconnectTimerRef = useRef<number | null>(null);

  const hasActiveSubscriptions = useCallback(() => {
    return Object.values(subscriptionsRef.current).some((callbacks) => callbacks.length > 0);
  }, []);

  const disconnect = useCallback(() => {
    if (disconnectTimerRef.current !== null) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    Object.values(brokerSubscriptionsRef.current).forEach((subscription) => {
      try { subscription.unsubscribe(); } catch { /* connection may already be closed */ }
    });
    brokerSubscriptionsRef.current = {};
    if (clientRef.current) {
      try {
        clientRef.current.deactivate();
      } catch (err) {
        console.error('Error deactivating WebSocket client:', err);
      }
      clientRef.current = null;
    }
    setIsConnected(false);
  }, []);

  const connect = useCallback(() => {
    if (!WEBSOCKET_ENABLED) return;

    try {
      const token = getAuthToken() || getStoredAccessToken();
      if (!token) {
        disconnect();
        return;
      }

      if (clientRef.current?.connected || clientRef.current?.active) {
        return;
      }

      if (clientRef.current) {
        disconnect();
      }

      const stompUrl = stripUrlFragmentForWebSocket(
        import.meta.env.VITE_NOTIFICATION_STOMP_URL || '/ws'
      );

      const client = new Client({
        webSocketFactory: () => {
          try {
            return new SockJS(stompUrl);
          } catch (err) {
            console.error('Failed to create SockJS connection:', err);
            throw err;
          }
        },
        connectHeaders: { Authorization: `Bearer ${token}` },
        reconnectDelay: 5000,
        onConnect: () => {
          if (clientRef.current !== client) return;
          setIsConnected(true);
          Object.keys(subscriptionsRef.current).forEach((dest) => {
            if (subscriptionsRef.current[dest].length === 0 || brokerSubscriptionsRef.current[dest]) return;
            try {
              brokerSubscriptionsRef.current[dest] = client.subscribe(dest, (message) => {
                try {
                  const payload = JSON.parse(message.body);
                  [...(subscriptionsRef.current[dest] ?? [])].forEach((cb) => {
                    try {
                      cb(payload);
                    } catch (err) {
                      console.error('Error in WebSocket callback:', err);
                    }
                  });
                } catch (err) {
                  console.error('Error parsing WebSocket message:', err);
                }
              });
            } catch (err) {
              console.error('Error subscribing to destination:', dest, err);
            }
          });
        },
        onDisconnect: () => {
          if (clientRef.current !== client) return;
          brokerSubscriptionsRef.current = {};
          setIsConnected(false);
        },
        onStompError: (frame) => {
          console.error('STOMP error', frame);
          setIsConnected(false);
        },
        onWebSocketClose: () => {
          if (clientRef.current !== client) return;
          brokerSubscriptionsRef.current = {};
          setIsConnected(false);
        },
      });

      client.activate();
      clientRef.current = client;
    } catch (err) {
      console.error('Failed to initialize WebSocket connection:', err);
      setIsConnected(false);
    }
  }, [disconnect]);

  const reconnect = useCallback(() => {
    if (!hasActiveSubscriptions()) return;
    disconnect();
    connect();
  }, [disconnect, connect, hasActiveSubscriptions]);

  useEffect(() => {
    const onTokenRefreshed = () => {
      reconnect();
    };
    window.addEventListener(AUTH_TOKEN_REFRESHED_EVENT, onTokenRefreshed);

    return () => {
      window.removeEventListener(AUTH_TOKEN_REFRESHED_EVENT, onTokenRefreshed);
      disconnect();
    };
  }, [connect, disconnect, reconnect]);

  const subscribe = useCallback((destination: string, callback: (message: any) => void) => {
    if (disconnectTimerRef.current !== null) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    if (!subscriptionsRef.current[destination]) {
      subscriptionsRef.current[destination] = [];
    }
    subscriptionsRef.current[destination].push(callback);

    const client = clientRef.current;
    if (client?.connected && !brokerSubscriptionsRef.current[destination]) {
      brokerSubscriptionsRef.current[destination] = client.subscribe(destination, (message) => {
        try {
          const payload = JSON.parse(message.body);
          [...(subscriptionsRef.current[destination] ?? [])].forEach((cb) => cb(payload));
        } catch (err) {
          console.error('Error parsing WebSocket message:', err);
        }
      });
    } else {
      connect();
    }

    return () => {
      subscriptionsRef.current[destination] = subscriptionsRef.current[destination].filter(
        (cb) => cb !== callback
      );
      if (subscriptionsRef.current[destination].length === 0) {
        const brokerSubscription = brokerSubscriptionsRef.current[destination];
        if (brokerSubscription) {
          try { brokerSubscription.unsubscribe(); } catch { /* connection may already be closed */ }
          delete brokerSubscriptionsRef.current[destination];
        }
        delete subscriptionsRef.current[destination];
      }
      if (!hasActiveSubscriptions()) {
        // React effects commonly unsubscribe and subscribe again in the same render cycle.
        // A short grace period prevents a full SockJS/STOMP reconnect storm.
        disconnectTimerRef.current = window.setTimeout(() => {
          disconnectTimerRef.current = null;
          if (!hasActiveSubscriptions()) disconnect();
        }, 1000);
      }
    };
  }, [connect, disconnect, hasActiveSubscriptions]);

  const publish = useCallback((destination: string, body: string | object) => {
    const client = clientRef.current;
    if (!client?.connected) return;
    const bodyStr = typeof body === 'string' ? body : JSON.stringify(body);
    client.publish({ destination, body: bodyStr });
  }, []);

  const contextValue = useMemo(
    () => ({ subscribe, publish, isConnected }),
    [subscribe, publish, isConnected]
  );

  return (
    <WebSocketContext.Provider value={contextValue}>
      {children}
    </WebSocketContext.Provider>
  );
};
