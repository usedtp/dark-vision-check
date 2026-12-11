/*
 * Which loaded copy of Dark Vision Check acts. Normally only the installed copy is loaded. A usedtp Logger dry run
 * loads a branch copy next to it: while the dry run runs only the branch copy acts, and afterwards only the
 * installed copy does again. Every hook goes through acting(), so two copies never both act.
 * Copies before 1.5.0 do not check this: dry-run a branch only in a world that runs 1.5.0 or newer.
 */

const me = Symbol("dark-vision-check copy");
let dryRunCopy = false;

/** Does this copy act right now? */
export function acting() {
  const active = globalThis.darkVisionCheckDryRun;
  return active ? active === me : !dryRunCopy;
}

/** Make this copy the acting one until the returned function is called. */
export function startDryRun() {
  if (globalThis.darkVisionCheckDryRun && globalThis.darkVisionCheckDryRun !== me) throw new Error("another Dark Vision Check dry run is running");
  dryRunCopy = true;
  globalThis.darkVisionCheckDryRun = me;
  return () => { if (globalThis.darkVisionCheckDryRun === me) delete globalThis.darkVisionCheckDryRun; };
}

/** Hooks.on, but the handler runs only while this copy acts. */
export function onHook(name, fn) {
  return Hooks.on(name, (...args) => (acting() ? fn(...args) : undefined));
}
