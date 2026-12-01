import client, { unwrap, unwrapList } from './client';

export const constructionRatesApi = {
  list: (params) => client.get('/construction-rates', { params }).then(unwrapList),
  get: (id) => client.get(`/construction-rates/${id}`).then(unwrap),
  bulk: (body) => client.post('/construction-rates/bulk', body).then(unwrap),
  update: (id, body) => client.put(`/construction-rates/${id}`, body).then(unwrap),
  remove: (id) => client.delete(`/construction-rates/${id}`).then(unwrap),
};
