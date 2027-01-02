const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const { ok } = require('../../utils/response');
const { passwordSchema } = require('../users/users.schemas');
const svc = require('./auth.service');
const { dbRateStore } = require('../../utils/dbRateStore');

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  store: dbRateStore('login'),
  skipSuccessfulRequests: true, // an office shares one address: only failed attempts count
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again later.' } }),
});

const ctxOf = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') });

router.post(
  '/login',
  loginLimiter,
  validate({ body: z.object({ login: z.string().trim().min(1).max(150), password: z.string().min(1).max(128), deviceName: z.string().max(100).optional(), portal: z.enum(['admin', 'gp']).optional() }) }),
  async (req, res) => ok(res, await svc.login(req.valid.body, ctxOf(req)), undefined, 'Logged in'),
);

router.post(
  '/refresh',
  validate({ body: z.object({ refreshToken: z.string().min(20).max(200) }) }),
  async (req, res) => ok(res, await svc.refresh(req.valid.body.refreshToken, ctxOf(req))),
);

router.post(
  '/logout',
  validate({ body: z.object({ refreshToken: z.string().max(200).optional() }) }),
  async (req, res) => {
    await svc.logout(req.valid.body.refreshToken);
    ok(res, {}, undefined, 'Logged out');
  },
);

router.get('/me', authenticate, async (req, res) => ok(res, await svc.sessionPayload(req.user.id, req.user.portal)));

router.post(
  '/change-password',
  authenticate,
  validate({ body: z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }) }),
  async (req, res) => {
    await svc.changePassword(req.user.id, req.valid.body);
    ok(res, {}, undefined, 'Password changed. Please log in again on other devices.');
  },
);

module.exports = router;
