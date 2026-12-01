import client, { unwrap } from './client';
import { crud } from './resources';

export const rolesApi = {
  ...crud('/roles'),
  /** options({ assignable: true }) → only roles a user may be given */
  options: (params) => client.get('/roles/options', { params }).then(unwrap),
  permissions: (id) => client.get(`/roles/${id}/permissions`).then(unwrap),
  savePermissions: (id, permissions) => client.put(`/roles/${id}/permissions`, { permissions }).then(unwrap),
};
