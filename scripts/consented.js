// add functionality that requires user consent here (analytics, martech, etc.)
import { loadScript } from './aem.js';
import { fetchPlaceholders } from './datalayer.js';

/**
 * Loads Adobe Launch (Tags) from the "launch" placeholder, then signals
 * scripts/custom-events.js via window._launchReady + the "launchReady" event
 * so queued events (page-view, form events) are flushed to Launch.
 */
async function loadLaunch() {
  const { launch } = await fetchPlaceholders();
  if (!launch) {
    // eslint-disable-next-line no-console
    console.warn('[launch] Placeholder "launch" is missing. Launch script will not be loaded.');
    return;
  }
  try {
    await loadScript(launch, { async: '' });
    window._launchReady = true; // eslint-disable-line no-underscore-dangle
    document.dispatchEvent(new CustomEvent('launchReady'));
    // eslint-disable-next-line no-console
    console.info('[launch] Launch script loaded and launchReady dispatched.');
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('[launch] Failed to load Launch script:', launch);
  }
}

loadLaunch();
