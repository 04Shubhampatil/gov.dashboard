import client, { unwrap } from './client';
import { crud } from './resources';

export const grampanchayatsApi = {
  ...crud('/grampanchayats'),
  options: (params) => client.get('/grampanchayats/options', { params }).then(unwrap),
};
