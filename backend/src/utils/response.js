const ok = (res, data, meta, message) => {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  if (message) body.message = message;
  return res.json(body);
};

const created = (res, data, message = 'Created') => res.status(201).json({ success: true, data, message });

module.exports = { ok, created };
