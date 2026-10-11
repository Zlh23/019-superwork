(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Flow = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  return require("./flow/internal/index.cjs");
});
