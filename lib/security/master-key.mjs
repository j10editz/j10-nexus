/**
 * The key that protects stored connection secrets.
 *
 * To replace a leaked key: add J10_MASTER_KEY next to the old J10_INTEGRATION_ENCRYPTION_KEY.
 * New secrets use the new key at once, old ones stay readable, and the background sweeper
 * re-encrypts them. When none are left, delete the old variable.
 */
export function masterKeys() {
  const keys = [];
  const current = process.env.J10_MASTER_KEY?.trim();
  if (current) {
    keys.push({ value: current, version: Number.parseInt(process.env.J10_MASTER_KEY_VERSION?.trim() || "2", 10) });
  }
  const old = process.env.J10_INTEGRATION_ENCRYPTION_KEY?.trim();
  if (old && old !== current) {
    keys.push({ value: old, version: Number.parseInt(process.env.J10_INTEGRATION_ENCRYPTION_KEY_VERSION?.trim() || "1", 10) });
  }
  return keys;
}

/** The key for new encryption and signing. Undefined when nothing is configured. */
export function activeMasterKey() {
  return masterKeys()[0]?.value;
}

/** True while an old key is still accepted. */
export function isRotatingMasterKey() {
  return masterKeys().length > 1;
}
