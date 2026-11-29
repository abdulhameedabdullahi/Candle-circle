/// <reference types="vite-plugin-pwa/react" />
import { useRegisterSW } from 'virtual:pwa-register/react';

export const UPDATE_TEXT = 'A new version is ready.';
export const UPDATE_BUTTON = 'Update now';

export type UpdateBannerProps = { show: boolean; onUpdate: () => void };

/** The banner itself. Shown only when `show` is true. */
export function UpdateBanner({ show, onUpdate }: UpdateBannerProps) {
  if (!show) return null;
  return (
    <div role="status" className="update-banner">
      <p>{UPDATE_TEXT}</p>
      <button type="button" onClick={onUpdate}>
        {UPDATE_BUTTON}
      </button>
    </div>
  );
}

/** Connects the banner to the service worker. It shows only when the worker reports an update. */
export function ServiceWorkerUpdate() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  return <UpdateBanner show={needRefresh} onUpdate={() => void updateServiceWorker(true)} />;
}
