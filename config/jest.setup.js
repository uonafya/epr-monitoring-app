/**
 * Jest test-environment polyfills.
 *
 * jsdom does not provide the WHATWG Encoding API (TextEncoder/TextDecoder), but
 * @dhis2/data-engine (pulled in transitively via @dhis2/app-runtime) references
 * TextEncoder at module-load time. Without this polyfill, any test suite whose
 * import graph reaches app-runtime (e.g. src/App.test.tsx) fails to load with
 * "ReferenceError: TextEncoder is not defined". Node's util provides spec-
 * compatible implementations.
 */
const { TextEncoder, TextDecoder } = require('util')

if (typeof global.TextEncoder === 'undefined') {
    global.TextEncoder = TextEncoder
}
if (typeof global.TextDecoder === 'undefined') {
    global.TextDecoder = TextDecoder
}
