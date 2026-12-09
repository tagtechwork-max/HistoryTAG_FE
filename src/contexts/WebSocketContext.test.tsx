import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@stomp/stompjs", () => ({
  Client: vi.fn(class {
    activate() {}
    deactivate() {}
  }),
}));

vi.mock("../api/client", () => ({
  AUTH_TOKEN_REFRESHED_EVENT: "auth-token-refreshed",
  getAuthToken: () => "test-token",
  getStoredAccessToken: () => "test-token",
  isTokenExpired: () => false,
  tryRefreshAccessToken: vi.fn(),
}));

vi.mock("../api/notification.api", () => ({
  getNotifications: vi.fn().mockResolvedValue([]),
  getUnreadCount: vi.fn().mockResolvedValue(2),
  markAsRead: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps HTTP notifications and notes available with WebSocket disabled", async () => {
  vi.stubEnv("VITE_WEBSOCKET_ENABLED", undefined);
  vi.stubEnv("VITE_NOTIFICATION_STOMP_URL", "/ws");
  vi.stubEnv("VITE_NOTIFICATION_WS_URL", "ws://localhost/ws");
  vi.stubEnv("VITE_NOTIFICATION_SSE_URL", undefined);
  const nativeWebSocket = vi.fn();
  const fetchNotes = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
  vi.stubGlobal("WebSocket", nativeWebSocket);
  vi.stubGlobal("fetch", fetchNotes);

  const { Client } = await import("@stomp/stompjs");
  const { getNotifications, getUnreadCount } = await import("../api/notification.api");
  const { NotificationProvider } = await import("../context/NotificationContext");
  const { default: TaskNotes } = await import("../components/TaskNotes");
  const { WebSocketProvider, useWebSocket } = await import("./WebSocketContext");

  function Subscriber() {
    const { subscribe } = useWebSocket();
    useEffect(() => subscribe("/topic/tasks", () => {}), [subscribe]);
    return null;
  }

  vi.useFakeTimers();
  render(
    <WebSocketProvider>
      <NotificationProvider>
        <Subscriber />
        <TaskNotes taskId={23} />
      </NotificationProvider>
    </WebSocketProvider>,
  );

  await act(async () => {
    await vi.advanceTimersByTimeAsync(12_000);
  });
  await vi.dynamicImportSettled();

  expect(Client).not.toHaveBeenCalled();
  expect(nativeWebSocket).not.toHaveBeenCalled();
  expect(getNotifications).toHaveBeenCalled();
  expect(getUnreadCount).toHaveBeenCalledTimes(2);
  expect(fetchNotes).toHaveBeenCalledWith(expect.stringContaining("/23/notes"), expect.anything());
});
