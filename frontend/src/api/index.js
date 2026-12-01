// One module per REST resource (see docs/API.md). Kept UI-free so a mobile client can mirror it.
export { default as client, API_BASE, apiError } from './client';
export { tokenStore } from './tokenStore';
export { authApi } from './auth';
export { modulesApi } from './modules';
export { dashboardApi } from './dashboard';
export { mastersApi } from './masters';
export { geoApi } from './geo';
export { grampanchayatsApi } from './grampanchayats';
export { usersApi } from './users';
export { rolesApi } from './roles';
export { financialYearsApi } from './financialYears';
export { constructionRatesApi } from './constructionRates';
export { depreciationRatesApi } from './depreciationRates';
export { lightWaterTaxesApi } from './lightWaterTaxes';
export { pincodeApi } from './pincode';
