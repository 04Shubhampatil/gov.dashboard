import client, { unwrap } from './client';

export const authApi = {
  login: (login, password, portal = 'admin') => client.post('/auth/login', { login, password, portal, deviceName: 'web' }).then(unwrap),
  me: () => client.get('/auth/me').then(unwrap),
  logout: (refreshToken) => client.post('/auth/logout', { refreshToken }).then(unwrap),
  changePassword: (currentPassword, newPassword) =>
    client.post('/auth/change-password', { currentPassword, newPassword }).then(unwrap),
};
