import client, { unwrap } from './client';
import { crud } from './resources';

export const usersApi = {
  ...crud('/users'),
  stats: (params) => client.get('/users/stats', { params }).then(unwrap),
  /** → { emailTaken, mobileTaken } */
  checkAvailability: (params) => client.get('/users/check-availability', { params }).then(unwrap),
  setVerification: (id, isVerified) => client.patch(`/users/${id}/verification`, { isVerified }).then(unwrap),
  uploadProfilePic: (id, file) => {
    const fd = new FormData();
    fd.append('file', file);
    return client.post(`/users/${id}/profile-pic`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }).then(unwrap);
  },
  importCsv: (file, roleId) => {
    const fd = new FormData();
    fd.append('roleId', String(roleId));
    fd.append('file', file);
    return client.post('/users/import', fd, { headers: { 'Content-Type': 'multipart/form-data' } }).then(unwrap);
  },
  /** Downloads the 42-column CSV template (with auth header) and saves it. */
  downloadTemplate: async () => {
    const res = await client.get('/users/import/template', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'users-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  },
};
