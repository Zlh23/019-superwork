import { registerHooks } from "node:module";
import React from "react";

globalThis.React = React;

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".module.css")) return nextLoad(url, context);
    return {
      format: "module",
      shortCircuit: true,
      source: "export default new Proxy({}, { get: (_, name) => String(name) });",
    };
  },
});
