"use client";

import { useCallback, useEffect, useState } from "react";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface WebPushState {
  supported: boolean;
  configured: boolean;
  subscribed: boolean;
  permission: NotificationPermission | "unsupported";
  isIosNeedsInstall: boolean;
  busy: boolean;
  enablePush: () => Promise<{ ok: boolean; error?: string }>;
  disablePush: () => Promise<{ ok: boolean; error?: string }>;
}

export function useWebPush(): WebPushState {
  const vapidPublicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
  const configured = Boolean(vapidPublicKey);

  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const [isIosNeedsInstall, setIsIosNeedsInstall] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const ua = window.navigator.userAgent || "";
    const isIos =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === "MacIntel" &&
        window.navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);

    if (isIos && !isStandalone) {
      setIsIosNeedsInstall(true);
    }

    const hasApis =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setSupported(hasApis);

    if (!hasApis) return;
    setPermission(Notification.permission);

    navigator.serviceWorker
      .getRegistration("/sw.js")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => {
        setSubscribed(Boolean(sub));
      })
      .catch(() => {});
  }, []);

  const enablePush = useCallback(async () => {
    if (!configured) {
      return {
        ok: false,
        error: "Push notifications are not configured on the server yet.",
      };
    }
    if (!supported) {
      return {
        ok: false,
        error: isIosNeedsInstall
          ? "On iPhone, tap Share → Add to Home Screen first, then open the installed app to enable notifications."
          : "This browser does not support push notifications.",
      };
    }

    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        return {
          ok: false,
          error:
            perm === "denied"
              ? "Notifications are blocked in your browser settings. Allow notifications for this site and try again."
              : "Notification permission was not granted.",
        };
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const json = subscription.toJSON();
      const res = await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: subscription.endpoint,
          keys: {
            p256dh: json.keys?.p256dh,
            auth: json.keys?.auth,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save push subscription.");
      }

      setSubscribed(true);
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not enable push notifications.",
      };
    } finally {
      setBusy(false);
    }
  }, [configured, supported, isIosNeedsInstall, vapidPublicKey]);

  const disablePush = useCallback(async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await fetch("/api/notifications/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
      }
      setSubscribed(false);
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not disable push notifications.",
      };
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    supported,
    configured,
    subscribed,
    permission,
    isIosNeedsInstall,
    busy,
    enablePush,
    disablePush,
  };
}
