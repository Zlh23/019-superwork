/** Stable path identity for one stage and root runtime event. */
function stayPathId(stage, eventKey) {
  const rootEvent = String(eventKey || "_").split(">")[0];
  return String(stage || "_") + "\x1f" + rootEvent;
}

module.exports = { stayPathId };
