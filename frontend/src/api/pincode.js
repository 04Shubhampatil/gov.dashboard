import client, { unwrap } from './client';

/** → { pincode, state, district, taluka, offices: string[] } (404 if unknown) */
export const pincodeApi = { lookup: (pin) => client.get(`/pincode/${pin}`).then(unwrap) };
