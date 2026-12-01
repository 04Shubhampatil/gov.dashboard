import client, { unwrap, unwrapList } from './client';

export const lightWaterTaxesApi = {
  slabs: () => client.get('/light-water-taxes/slabs').then(unwrap),
  list: (params) => client.get('/light-water-taxes', { params }).then(unwrapList),
  get: (id) => client.get(`/light-water-taxes/${id}`).then(unwrap),
  bulk: (body) => client.post('/light-water-taxes/bulk', body).then(unwrap),
  update: (id, body) => client.put(`/light-water-taxes/${id}`, body).then(unwrap),
  remove: (id) => client.delete(`/light-water-taxes/${id}`).then(unwrap),
};
