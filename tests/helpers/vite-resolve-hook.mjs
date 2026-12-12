// Node ESM needs file extensions; the renderer sources rely on Vite's
// extensionless resolution (the house style across src/store/*). This hook
// lets the test runner import those modules unmodified.
export function resolve(specifier, context, next) {
  if (specifier.startsWith('.') && !/\.[a-z0-9]+(\?|$)/i.test(specifier)) {
    return next(`${specifier}.js`, context);
  }
  return next(specifier, context);
}
