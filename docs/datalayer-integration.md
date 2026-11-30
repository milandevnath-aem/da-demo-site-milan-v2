# Data Layer + Launch Integration

This is a port of the `window.dataLayer` + Launch pattern from `public-bodea-site`. It is **not** Adobe Client Data Layer (`window.adobeDataLayer`).

## Files

| File | Status | Role |
|---|---|---|
| `scripts/datalayer.js` | new | Builds and owns `window.dataLayer`. Exposes `updateDataLayer`, `getDataLayerProperty`, `resetDataLayerToInitial`, `clearDataLayer`, `getDataLayerQueueStatus`, `getDataLayerYesNo`, `getDataLayerDate` and `fetchPlaceholders` |
| `scripts/custom-events.js` | new (copied) | `dispatchCustomEvent(name)` fires DOM events for Launch. Queues events in sessionStorage until Launch is ready. Fires `page-view` |
| `scripts/form-data-layer.js` | new (copied) | Maps form fields to XDM-style paths: `syncFormDataLayer`, `attachLiveFormSync`, `fetchButtonDataSheet`, `submitToWebhook` |
| `scripts/scripts.js` | changed | Statically imports `datalayer.js` so it is ready before blocks decorate. Calls `initializeCustomEvents()` in `loadDelayed()` |
| `scripts/consented.js` | changed | Loads Launch from the `launch` placeholder, **only after consent**. Then sets `window._launchReady` and dispatches `launchReady` |

## Differences from public-bodea

| public-bodea | here | why |
|---|---|---|
| Launch loaded by an inline script in `head.html` | Loaded in `scripts/consented.js` | This repo's CSP (`nonce` + `strict-dynamic` + Trusted Types) blocks inline scripts without a nonce. Martech also belongs behind consent and out of the LCP path |
| `fetchPlaceholders` from `aem.js` | Small `fetchPlaceholders()` in `datalayer.js` | The vendored `aem.js` in this repo no longer exports it |
| Launch waits in `delayed.js` | `initializeCustomEvents()` in `loadDelayed()` | This repo has no `delayed.js`. Events queue until `launchReady` |
| Cart and flight helpers (`addToCart`, `getDataLayerFlightClass/Length`) | Dropped | No commerce or flight blocks here. Copy them back if needed |

## Runtime flow

```
scripts.js (eager)
  └─ import datalayer.js
       ├─ restore localStorage 'project_dataLayer' (TTL 30 days)
       │    or seed from placeholder "datalayer" (JSON string)
       ├─ add ECID (sessionStorage) and page.title / page.name
       ├─ window.dataLayer = …, _dataLayerReady = true
       └─ replay any updateDataLayer() calls made before ready
blocks decorate → window.updateDataLayer({...}) → 'dataLayerUpdated' event
                → dispatchCustomEvent('x')   → DOM CustomEvent 'x' {detail:{dataLayer}}
loadDelayed()
  ├─ initializeCustomEvents() → waits up to 10s for Launch → 'page-view'
  │     (Launch not ready → queued in sessionStorage 'project_launch_event_queue', 30 min, max 100)
  └─ consent-check.js → consent granted → consented.js
        └─ loadScript(placeholder "launch") → _launchReady + 'launchReady'
              → custom-events flushes queue (detail.replayed = true)
```

Consent is a stub right now: it defaults to **declined**. For testing, add `?consent=accept` to the URL. Replace `hasConsent()` in `consent-check.js` with a real CMP.

## Content setup (DA)

Create the sheet `/placeholders` at the DA site root with columns **Key** and **Text**, then preview and publish it:

| Key | Text |
|---|---|
| `launch` | Launch embed URL, e.g. `https://assets.adobedtm.com/<org>/<property>/launch-<env>.min.js` |
| `datalayer` | `{"page":{},"product":{},"project":{"id":"da-demo"},"form":{}}` |

Check: `https://main--da-demo-site-milan-v2--milandevnath-aem.aem.live/placeholders.json`.

## Launch property setup

- **Data elements:** Custom Code `return window.dataLayer.page.name;` (or `event.detail.dataLayer.page.name` inside a rule).
- **Rules:** Event = Core → Custom Event, type `page-view` (or a block's event name) on `document`.
- **Action:** Web SDK → Send event, using an XDM object built from the data elements.

## Using it in a block

```js
import { dispatchCustomEvent } from '../../scripts/custom-events.js';
import { syncFormDataLayer, attachLiveFormSync, DEFAULT_FORM_FIELD_MAP } from '../../scripts/form-data-layer.js';

attachLiveFormSync(form, DEFAULT_FORM_FIELD_MAP);       // keep dataLayer updated while typing
form.addEventListener('submit', () => {
  syncFormDataLayer(form, DEFAULT_FORM_FIELD_MAP);
  window.updateDataLayer({ form: { name: 'contact-us', action: 'submit' } });
  dispatchCustomEvent('form-submit');
});
```

## Debugging (DevTools console)

- `window.dataLayer` or `getDataLayerProperty('page.name')`
- `getDataLayerQueueStatus()`
- `JSON.parse(sessionStorage.project_launch_event_queue)`
- `clearDataLayer()`, then reload to re-seed from the placeholder
- `window._satellite` exists once Launch has loaded
