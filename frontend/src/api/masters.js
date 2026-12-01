import client, { unwrap, unwrapList } from './client';

export const mastersApi = {
  /** Catalogue with field metadata: [{ key, title, titleMr, nameLabel, fields, columns }] */
  catalogue: () => client.get('/masters').then(unwrap),
  list: (key, params) => client.get(`/masters/${key}`, { params }).then(unwrapList),
  options: (key, params) => client.get(`/masters/${key}/options`, { params }).then(unwrap),
  checkName: (key, name, excludeId) =>
    client.get(`/masters/${key}/check-name`, { params: { name, excludeId } }).then(unwrap),
  get: (key, id) => client.get(`/masters/${key}/${id}`).then(unwrap),
  create: (key, body) => client.post(`/masters/${key}`, body).then(unwrap),
  update: (key, id, body) => client.put(`/masters/${key}/${id}`, body).then(unwrap),
  setStatus: (key, id, isActive) => client.patch(`/masters/${key}/${id}/status`, { isActive }).then(unwrap),
  remove: (key, id) => client.delete(`/masters/${key}/${id}`).then(unwrap),
};
