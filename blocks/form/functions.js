/**
 * Get Full Name
 * @name getFullName Concats first name and last name
 * @param {string} firstname in Stringformat
 * @param {string} lastname in Stringformat
 * @return {string}
 */
function getFullName(firstname, lastname) {
  return `${firstname} ${lastname}`.trim();
}

/**
 * Custom submit function
 * @param {scope} globals
 */
function submitFormArrayToString(globals) {
  const data = globals.functions.exportData();
  Object.keys(data).forEach((key) => {
    if (Array.isArray(data[key])) {
      data[key] = data[key].join(',');
    }
  });
  globals.functions.submitForm(data, true, 'application/json');
}

/**
 * Calculate the number of days between two dates.
 * @param {*} endDate
 * @param {*} startDate
 * @returns {number} returns the number of days between two dates
 */
function days(endDate, startDate) {
  const start = typeof startDate === 'string' ? new Date(startDate) : startDate;
  const end = typeof endDate === 'string' ? new Date(endDate) : endDate;

  // return zero if dates are valid
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 0;
  }

  const diffInMs = Math.abs(end.getTime() - start.getTime());
  return Math.floor(diffInMs / (1000 * 60 * 60 * 24));
}

/**
 * Count names entered one per line
 * @name countNames Counts the non-empty lines in a text
 * @param {string} names one name per line
 * @return {number}
 */
function countNames(names) {
  return String(names || '').split('\n').filter((n) => n.trim()).length;
}

const POSTAL_CODES = {
  india: { label: 'PIN code', hint: '6 digits, e.g. 400001', pattern: /^[1-9][0-9]{5}$/ },
  usa: { label: 'ZIP code', hint: '5 digits, e.g. 10001 or 10001-1234', pattern: /^\d{5}(-\d{4})?$/ },
  uk: { label: 'Postcode', hint: 'e.g. SW1A 1AA', pattern: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i },
};

/**
 * Postal code status for the selected country
 * @name postalCodeStatus Checks the PIN (India), ZIP (USA) or Postcode (UK) for a country
 * @param {string} country country value: india, usa or uk
 * @param {string} code the postal code entered
 * @return {string}
 */
function postalCodeStatus(country, code) {
  const rule = POSTAL_CODES[country];
  if (!rule) return 'Select a country first';
  const value = String(code || '').trim();
  if (!value) return `Enter your ${rule.label} (${rule.hint})`;
  return rule.pattern.test(value)
    ? `Valid ${rule.label}`
    : `Invalid ${rule.label}: ${rule.hint}`;
}

/**
 * Builds { a: { b: value } } from "a.b".
 * @private
 */
function toNested(path, value) {
  return String(path).split('.').filter(Boolean).reduceRight((acc, key) => ({ [key]: acc }), value);
}

/**
 * Save a field value in the page dataLayer
 * @name setDataLayer Saves a value in the page dataLayer at a path, e.g. person.name.firstName
 * @param {string} path dataLayer path, e.g. person.name.firstName
 * @param {string} value value to save (pick a field)
 * @return {string}
 */
function setDataLayer(path, value) {
  // Rules that run inside the form Web Worker have no window; skip quietly there.
  if (typeof window === 'undefined' || typeof window.updateDataLayer !== 'function' || !path) {
    return value;
  }
  window.updateDataLayer(toNested(path, value ?? ''));
  return value;
}

/**
 * Send a form event to Launch through the dataLayer
 * @name trackFormEvent Sends a form event to Launch, e.g. form-start, form-submit, form-error
 * @param {string} eventName event name Launch listens for, e.g. form-submit
 * @param {scope} globals
 * @return {string}
 */
function trackFormEvent(eventName, globals) {
  if (typeof window === 'undefined' || typeof window.updateDataLayer !== 'function' || !eventName) {
    return eventName;
  }
  // e.g. /content/forms/af/contact-us-form-test/jcr:content/root/section/form
  const formPath = globals?.form?.$properties?.['fd:path'] || '';
  const formPage = formPath.split('/jcr:content')[0];
  window.updateDataLayer({
    form: {
      name: formPage.split('/').pop() || '',
      path: formPage,
      event: eventName,
    },
  });
  // Same URL as scripts.js imports, so this reuses the page's queue and Launch state.
  import(`${window.hlx?.codeBasePath || ''}/scripts/custom-events.js`)
    .then(({ dispatchCustomEvent }) => dispatchCustomEvent(eventName))
    // eslint-disable-next-line no-console
    .catch((e) => console.warn('[trackFormEvent] custom-events.js not available', e));
  return eventName;
}

// eslint-disable-next-line import/prefer-default-export
export {
  getFullName, days, submitFormArrayToString, countNames, postalCodeStatus,
  setDataLayer, trackFormEvent,
};
