"use client";

import { useEffect } from "react";

export function ShareWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register("/share-worker.js", { scope: "/" })
        .catch((error) => console.warn("PPP share registration failed", error));
    }
  }, []);
  return null;
}
