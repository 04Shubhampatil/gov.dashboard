import client, { unwrap, unwrapList } from './client';

/**
 * Builds the standard CRUD calls for a REST resource that follows docs/API.md.
 * `list(params)` → { data, meta }; others → data.
 */
export function crud(base) {
  return {
    list: (params) => client.get(base, { params }).then(unwrapList),
    get: (id) => client.get(`${base}/${id}`).then(unwrap),
    create: (body) => client.post(base, body).then(unwrap),
    update: (id, body) => client.put(`${base}/${id}`, body).then(unwrap),
    setStatus: (id, isActive) => client.patch(`${base}/${id}/status`, { isActive }).then(unwrap),
    remove: (id) => client.delete(`${base}/${id}`).then(unwrap),
  };
}

/** Strips empty values so they are not sent as query params. */
export function cleanParams(params = {}) {
  const out = {};
  Object.entries(params).forEach(([k, v]) => {
    if (v !== '' && v !== null && v !== undefined) out[k] = v;
  });
  return out;
}
