/**
 * Fetch Shim
 * This module is aliased to various fetch polyfills in next.config.ts
 * to prevent them from overwriting the native fetch implementation.
 */

const getGlobal = () => {
  if (typeof self !== 'undefined') return self;
  if (typeof window !== 'undefined') return window;
  if (typeof global !== 'undefined') return global;
  return {};
};

const g = getGlobal();

// Use the native fetch if available, otherwise null
const nativeFetch = g.fetch ? g.fetch.bind(g) : null;

// Export the fetch function directly
module.exports = nativeFetch;

// Support various export patterns
if (nativeFetch) {
  module.exports.default = nativeFetch;
  module.exports.fetch = nativeFetch;
  
  // Also export Headers, Request, Response if they exist
  module.exports.Headers = g.Headers;
  module.exports.Request = g.Request;
  module.exports.Response = g.Response;
}

// Log once in the browser to confirm the shim is active
if (typeof window !== 'undefined' && !window.__FETCH_SHIM_LOGGED__) {
  window.__FETCH_SHIM_LOGGED__ = true;
  console.log('[Fetch Shim] Active - Native fetch preserved.');
}
