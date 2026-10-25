"use strict";

function registerForceRefreshHotkey(webContents) {
  webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || input.key !== "F5") return;
    event.preventDefault();
    webContents.reloadIgnoringCache();
  });
}

module.exports = { registerForceRefreshHotkey };
