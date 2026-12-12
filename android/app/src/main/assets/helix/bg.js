// Vastra: let audio and video keep playing when the screen is off or Vastra
// is in the background. Sites pause media when the page reports "hidden";
// this page keeps reporting "visible" so your podcast or music carries on.
(function () {
  try {
    const d = document.wrappedJSObject;
    const visible = exportFunction(function () { return "visible"; }, window);
    const notHidden = exportFunction(function () { return false; }, window);
    Object.defineProperty(d, "visibilityState", { get: visible, configurable: true });
    Object.defineProperty(d, "webkitVisibilityState", { get: visible, configurable: true });
    Object.defineProperty(d, "hidden", { get: notHidden, configurable: true });
    Object.defineProperty(d, "webkitHidden", { get: notHidden, configurable: true });
  } catch (e) {}
  const stop = e => e.stopImmediatePropagation();
  window.addEventListener("visibilitychange", stop, true);
  document.addEventListener("visibilitychange", stop, true);
  document.addEventListener("webkitvisibilitychange", stop, true);
})();
