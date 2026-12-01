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

## Adaptive Forms (Rule Editor)

AEM adaptive forms send data to the dataLayer through two custom functions in `blocks/form/functions.js`. The same code is in da-demo-site-milan-v2, public-bodea-site and migration-parent-repo.

| Function | Rule Editor label | Does |
|---|---|---|
| `setDataLayer(path, value)` | "Saves a value in the page dataLayer at a path" | `updateDataLayer({ a: { b: value } })` for `path = "a.b"` |
| `trackFormEvent(eventName)` | "Sends a form event to Launch" | `dataLayer.form = { name, path, event }`, then `dispatchCustomEvent(eventName)` |

- **Where the Rule Editor gets the list:** it reads the `functions.js` of the site named in the form's EDS config (public-bodea-site). At runtime the page uses **its own** `functions.js`, so every site that renders the form needs the same functions.
- **The form name** comes from `$properties['fd:path']`, e.g. `/content/forms/af/contact-us-form-test` gives `contact-us-form-test`. (`$name` and `$id` are just `"$form"`.)
- **The "is initialized" event runs inside the Web Worker**, which has no `window`, so both functions do nothing there. For "form start", use the first field's **is changed** event or a **click** event.
- **Events are queued** in sessionStorage until Launch loads, which on da-demo means after consent.

### Rules for contact-us-form-test (UE, then Rule Editor)

To add each rule: select the component, open Rule Editor, click **Create**, set **When**, then **Then → Invoke function output** (or **Invoke Service** / **Function output**, depending on the UI version). Search for the function in lowercase, double-click it, and fill in the arguments. Type a **string** argument as text. For a **field** argument, pick the component.

| Component | When | Then: invoke | Arguments |
|---|---|---|---|
| fullName | is changed | setDataLayer | `"person.name.fullName"`, fullName |
| email | is changed | setDataLayer | `"personalEmail.address"`, email |
| country | is changed | setDataLayer | `"homeAddress.country"`, country |
| postalCode | is changed | setDataLayer | `"homeAddress.postalCode"`, postalCode |
| topic | is changed | setDataLayer | `"form.topic"`, topic |
| fullName | is changed | trackFormEvent | `"form-start"` (fires on each change; Launch can dedupe per session) |
| submit | is clicked | trackFormEvent | `"form-submit-click"` |
| FORM | Successful Submission | trackFormEvent | `"form-submit"` (needs a submit action on the form) |
| FORM | Error in Submission | trackFormEvent | `"form-error"` |

Don't map `message`, `childrenNames` or other free text (personal data).

Compiled output (`fd:events`), for checking a rule's JSON:
```
email change: if(contains($event.payload.changes[].propertyName,'value'), setDataLayer('personalEmail.address',$field.$value),{})
submit click: trackFormEvent('form-submit-click')
```
The runtime adds the `globals` argument by itself.

### Launch property

1. **Data elements** (Core, Custom Code):
   - `form.name` = `return event?.detail?.dataLayer?.form?.name || window.dataLayer?.form?.name;`
   - The same pattern for `form.event`, `personalEmail.address`, `homeAddress.postalCode`, `homeAddress.country`.
2. **XDM object data element** (Web SDK, XDM object), on a schema with the ExperienceEvent class plus the "Web Details" field group:
   - `eventType` = `web.formFilledOut` for `form-submit`, `web.formFilledOut.start`-style custom values for others (or `_tenant.form.event`)
   - `web.fillOutForm.name` (if the field group is present) or `_<tenant>.form.name` = %form.name%
   - `_<tenant>.form.path` = %form.path%
   - Identity: `identityMap.ECID` comes from the Web SDK automatically
   - Profile fields (`person.name`, `homeAddress.*`, `personalEmail.address`) only on a schema that allows them, and only with consent
3. **Rules**, one per event: **Event** = Core → Custom Event, type `form-submit` (also `form-start`, `form-submit-click`, `form-error`), on `document`. **Action** = Web SDK → Send event, Type = matching `eventType`, XDM = the XDM object data element.

### Check it

In DevTools on a page with the form, with `?consent=accept` on da-demo:
- `window.dataLayer.form` shows `{ name, path, event }` after a rule fires.
- `document.addEventListener('form-submit', e => console.log(e.detail))` logs the event.
- `_satellite.setDebug(true)` shows the Launch rule firing.
