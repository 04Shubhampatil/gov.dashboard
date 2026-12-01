import client, { unwrap } from './client';

export const modulesApi = { list: () => client.get('/modules').then(unwrap) };
