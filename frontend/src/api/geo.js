import client, { unwrap } from './client';

/** Omit the parent id to get every district / block. */
export const geoApi = {
  divisions: () => client.get('/divisions').then(unwrap),
  districts: (divisionId) => client.get('/districts', { params: { divisionId } }).then(unwrap),
  blocks: (districtId) => client.get('/blocks', { params: { districtId } }).then(unwrap),
};
