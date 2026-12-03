// Jest stub for @digitalbazaar/http-client. The real package boots itself through the `esm` loader
// (require('esm')(module)), which crashes under Jest on Node >= 20 ("Function.prototype.apply was
// called on undefined"). It is only pulled in transitively (@project-sunbird/client-services -> jsonld)
// and never makes a real request in unit tests.
module.exports = {
  httpClient: {},
  DEFAULT_HEADERS: {},
}
