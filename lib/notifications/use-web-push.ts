"use client";

import { useCallback, useEffect, useState } from "react";

function normalizeVapidKey(raw: string): string {
  return raw
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .replace(/\\n|\\r/g, "")
    .replace(/\s+/g, "")
    .replace(/=+$/, "");
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const cleaned = normalizeVapidKey(base64String);
  const padding = "=".repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function decodeAndValidateVapidPublicKey(
  raw: string
): { ok: true; key: Uint8Array<ArrayBuffer> } | { ok: false; error: string } {
  const cleaned = normalizeVapidKey(raw);
  if (!cleaned) {
    return {
      ok: false,
      error: "Push notifications are not configured on the server yet.",
    };
  }
  if (!/^[A-Za-z0-9\-_+/]+$/.test(cleaned)) {
    return {
      ok: false,
      error:
        "NEXT_PUBLIC_VAPID_PUBLIC_KEY contains invalid characters. Generate a fresh keypair with 'npx web-push generate-vapid-keys' and redeploy.",
    };
  }
  try {
    const key = urlBase64ToUint8Array(cleaned);
    // Web Push requires a 65-byte uncompressed P-256 EC public key starting with 0x04.
    if (key.length !== 65 || key[0] !== 0x04) {
      return {
        ok: false,
        error: `NEXT_PUBLIC_VAPID_PUBLIC_KEY is invalid (decoded ${key.length} bytes; expected a 65-byte uncompressed P-256 public key starting with 'B'). Make sure you didn't paste the private key or truncate it, then redeploy.`,
      };
    }
    return { ok: true, key };
  } catch {
    return {
      ok: false,
      error:
        "NEXT_PUBLIC_VAPID_PUBLIC_KEY could not be decoded. Re-copy the Public Key from 'npx web-push generate-vapid-keys' and redeploy.",
    };
  }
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
  const vapidPublicKey = normalizeVapidKey(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ""
  );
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

    const decodedKey = decodeAndValidateVapidPublicKey(vapidPublicKey);
    if (!decodedKey.ok) {
      return { ok: false, error: decodedKey.error };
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

      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        try {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: decodedKey.key,
          });
        } catch (subErr) {
          // If an older subscription exists with a rotated VAPID key, unsubscribe and retry once.
          if (
            subErr instanceof DOMException &&
            subErr.name === "InvalidStateError"
          ) {
            const existing = await registration.pushManager.getSubscription();
            if (existing) await existing.unsubscribe().catch(() => {});
            subscription = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: decodedKey.key,
            });
          } else {
            throw subErr;
          }
        }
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
