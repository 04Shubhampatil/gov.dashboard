import client, { unwrap } from './client';

export const authApi = {
  // no portal: the server signs the account in to its own panel (admin or gram panchayat) and says which
  login: (login, password) => client.post('/auth/login', { login, password, deviceName: 'web' }).then(unwrap),
  me: () => client.get('/auth/me').then(unwrap),
  logout: (refreshToken) => client.post('/auth/logout', { refreshToken }).then(unwrap),
  changePassword: (currentPassword, newPassword) =>
    client.post('/auth/change-password', { currentPassword, newPassword }).then(unwrap),
};
