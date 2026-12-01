import client, { unwrap } from './client';
import { crud } from './resources';

export const financialYearsApi = {
  ...crud('/financial-years'),
  options: () => client.get('/financial-years/options').then(unwrap),
};
