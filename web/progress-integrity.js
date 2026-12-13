(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.Remix2048ProgressIntegrity = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ALGORITHM = "SHA-256";
  const CANONICALIZATION = "remix2048-stable-json-v1";
  const HEX_DIGEST = /^[a-f0-9]{64}$/;

  function integrityError(code, message, cause) {
    const error = new Error(message);
    error.name = "ProgressIntegrityError";
    error.code = code;
    if (cause !== undefined) error.cause = cause;
    return error;
  }

  function stableStringify(value) {
    const ancestors = new WeakSet();

    function normalize(item) {
      if (item === null || typeof item === "string" || typeof item === "boolean") return item;
      if (typeof item === "number") {
        if (!Number.isFinite(item)) throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Integrity data must contain only finite numbers.");
        return item;
      }
      if (typeof item !== "object") {
        throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Integrity data must be JSON-compatible.");
      }
      if (ancestors.has(item)) {
        throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Cyclic integrity data is not supported.");
      }

      const prototype = Object.getPrototypeOf(item);
      if (Array.isArray(item)) {
        if (prototype !== Array.prototype || Object.getOwnPropertySymbols(item).length) {
          throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Integrity arrays must be ordinary arrays without symbol properties.");
        }
        const names = Object.getOwnPropertyNames(item);
        if (names.some(name => name !== "length" &&
            (!/^(0|[1-9]\d*)$/.test(name) || Number(name) >= item.length))) {
          throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Custom array properties are not supported.");
        }
        ancestors.add(item);
        const result = [];
        for (let index = 0; index < item.length; index += 1) {
          const descriptor = Object.getOwnPropertyDescriptor(item, String(index));
          if (!descriptor || !descriptor.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, "value")) {
            throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Sparse arrays and array accessors are not supported.");
          }
          result.push(normalize(descriptor.value));
        }
        ancestors.delete(item);
        return result;
      }

      if (prototype !== Object.prototype && prototype !== null) {
        throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Integrity objects must be plain objects.");
      }
      if (Object.getOwnPropertySymbols(item).length) {
        throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Symbol object properties are not supported.");
      }
      if (Object.getOwnPropertyNames(item).length !== Object.keys(item).length) {
        throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Non-enumerable object properties are not supported.");
      }
      ancestors.add(item);
      const result = Object.create(null);
      for (const key of Object.keys(item).sort()) {
        const descriptor = Object.getOwnPropertyDescriptor(item, key);
        if (!descriptor || !descriptor.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, "value")) {
          throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "Object accessors are not supported.");
        }
        result[key] = normalize(descriptor.value);
      }
      ancestors.delete(item);
      return result;
    }

    return JSON.stringify(normalize(value));
  }

  function getCrypto(options) {
    const cryptoApi = options && Object.prototype.hasOwnProperty.call(options, "crypto")
      ? options.crypto
      : (typeof globalThis !== "undefined" ? globalThis.crypto : null);
    const Encoder = options && Object.prototype.hasOwnProperty.call(options, "TextEncoder")
      ? options.TextEncoder
      : (typeof globalThis !== "undefined" ? globalThis.TextEncoder : null);
    if (!cryptoApi || !cryptoApi.subtle || typeof cryptoApi.subtle.digest !== "function" ||
        typeof Encoder !== "function") {
      throw integrityError("PROGRESS_INTEGRITY_UNAVAILABLE", "Web Crypto SHA-256 and TextEncoder are required.");
    }
    return { cryptoApi, Encoder };
  }

  async function createProgressIntegrity(record, options = {}) {
    let canonical;
    try { canonical = stableStringify(record); }
    catch (error) {
      if (error && error.code) throw error;
      throw integrityError("PROGRESS_INTEGRITY_INVALID_DATA", "The progress record could not be canonicalized.", error);
    }
    const { cryptoApi, Encoder } = getCrypto(options);
    try {
      const digest = await cryptoApi.subtle.digest("SHA-256", new Encoder().encode(canonical));
      const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      return Object.freeze({ algorithm: ALGORITHM, canonicalization: CANONICALIZATION, digest: hex });
    } catch (error) {
      throw integrityError("PROGRESS_INTEGRITY_FAILED", "The progress record digest could not be calculated.", error);
    }
  }

  async function verifyProgressIntegrity(record, integrity, options = {}) {
    if (!integrity || typeof integrity !== "object" || Array.isArray(integrity) ||
        Object.getOwnPropertyNames(integrity).length !== 3 ||
        Object.keys(integrity).length !== 3 ||
        !["algorithm", "canonicalization", "digest"].every(key => {
          const descriptor = Object.getOwnPropertyDescriptor(integrity, key);
          return descriptor && descriptor.enumerable &&
            Object.prototype.hasOwnProperty.call(descriptor, "value");
        }) ||
        integrity.algorithm !== ALGORITHM ||
        integrity.canonicalization !== CANONICALIZATION ||
        typeof integrity.digest !== "string" || !HEX_DIGEST.test(integrity.digest)) {
      return false;
    }
    const expected = await createProgressIntegrity(record, options);
    return expected.digest === integrity.digest;
  }

  return Object.freeze({
    ALGORITHM,
    CANONICALIZATION,
    stableStringify,
    createProgressIntegrity,
    verifyProgressIntegrity
  });
});
