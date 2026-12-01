import client, { unwrap } from './client';

export const dashboardApi = { summary: () => client.get('/dashboard/summary').then(unwrap) };
