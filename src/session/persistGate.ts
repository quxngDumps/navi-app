// Whether query data may be written to the encrypted on-device cache. Only a real signed-in session qualifies: demo and
// fake data must never be restored later as if it were a real account's, and a signed-out app caches nothing.
// A plain module flag because the persister is configured above the session provider.
let allowed = false;

export const setPersistAllowed = (value: boolean) => { allowed = value; };
export const isPersistAllowed = () => allowed;
