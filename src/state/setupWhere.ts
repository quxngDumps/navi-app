// Company and team of the device set up last: a batch of devices usually belongs together. In memory only, and cleared
// on every session change so the next account never starts on the previous one's company.
export type SetupWhere = { companyId?: number; team?: string };

let lastWhere: SetupWhere = {};

export const getSetupWhere = (): SetupWhere => lastWhere;
export const rememberSetupWhere = (where: SetupWhere) => { lastWhere = where; };
export const resetSetupWhere = () => { lastWhere = {}; };
