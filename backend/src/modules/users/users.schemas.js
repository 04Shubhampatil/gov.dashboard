const { z } = require('zod');
const { listQuerySchema, optionalId } = require('../../utils/list');

const blank = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const opt = (schema) => z.preprocess(blank, schema.optional().nullable());
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

// Same rule the legacy app enforced on new passwords set by users themselves.
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/\d/, 'Password needs a digit')
  .regex(/[@$!%*?&#]/, 'Password needs a special character (@$!%*?&#)');

// Legacy regexes (docs/PARITY.md §7)
const RE = {
  mobile: /^[6-9][0-9]{9}$/,
  email: /^\w+([-+.'][^\s]\w+)*@\w+([-.]\w+)*\.\w+([-.]\w+)*$/,
  pan: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
  aadhaar: /^[0-9]{12}$/,
  csc: /^[0-9]{12}$/,
  ifsc: /^[A-Z]{4}0[A-Z0-9]{6}$/,
  pincode: /^[0-9]{6}$/,
};

/** Email is the user's unique identifier (it replaces the legacy Surname field). Stored trimmed + lower-cased. */
const emailSchema = z
  .string({ required_error: 'Email is required' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(150)
  .regex(RE.email, 'Invalid email address');

const userInput = z.object({
  roleId: z.coerce.number().int().positive(),
  gpStatus: z.enum(['single', 'cluster']).default('single'),
  grampanchayatIds: z.array(z.coerce.number().int().positive()).max(500).default([]),

  email: emailSchema,
  mobile: z.string().trim().regex(RE.mobile, 'Mobile must be 10 digits starting with 6-9'),
  fullName: opt(z.string().trim().max(150)),
  firstName: opt(z.string().trim().max(60).regex(/^[ऀ-ॿa-zA-Z\s.'-]+$/, 'Letters only')),
  middleName: opt(z.string().trim().max(60).regex(/^[ऀ-ॿa-zA-Z\s.'-]+$/, 'Letters only')),
  mothersName: opt(z.string().trim().max(100)),
  gender: z.enum(['male', 'female'], { message: 'Select gender' }),
  maritalStatus: opt(z.enum(['married', 'unmarried'])),
  dob: opt(date),
  bloodGroup: opt(z.string().trim().max(5)),
  permanentAddress: opt(z.string().trim().max(500)),
  currentAddress: opt(z.string().trim().max(500)),
  whatsapp: opt(z.string().trim().regex(/^[0-9]{10}$/, 'WhatsApp must be 10 digits')),
  pan: opt(z.string().trim().toUpperCase().regex(RE.pan, 'Invalid PAN (e.g. ABCDE1234F)')),
  aadhaar: opt(z.string().trim().regex(RE.aadhaar, 'Aadhaar must be 12 digits')),

  // operator / CSC block
  lgdId: opt(z.string().trim().max(30)),
  percentage: opt(z.coerce.number().min(0).max(100)),
  uniqueNo: opt(z.string().trim().max(50)),
  cscId: opt(z.string().trim().regex(RE.csc, 'CSC ID must be 12 digits')),
  cscCreatedOn: opt(date),
  cscActive: opt(z.boolean()),
  csc2Id: opt(z.string().trim().max(50)),
  len1: opt(z.string().trim().max(50)),
  len2: opt(z.string().trim().max(50)),
  bankName: opt(z.string().trim().max(120)),
  bankBranch: opt(z.string().trim().max(120)),
  bankAccountNo: opt(z.string().trim().regex(/^[0-9]{6,20}$/, 'Account number must be 6-20 digits')),
  ifsc: opt(z.string().trim().toUpperCase().regex(RE.ifsc, 'Invalid IFSC (e.g. SBIN0001234)')),

  // GP-users form
  pincode: opt(z.string().trim().regex(RE.pincode, 'Pincode must be 6 digits')),
  state: opt(z.string().trim().max(80)),
  districtName: opt(z.string().trim().max(80)),
  taluka: opt(z.string().trim().max(80)),
  officeName: opt(z.string().trim().max(120)),
  address: opt(z.string().trim().max(500)),

  username: opt(z.string().trim().min(3).max(60).regex(/^[a-zA-Z0-9_.-]+$/, 'Only letters, digits, _ . - allowed')),
});

const withName = (s) =>
  s.superRefine((b, ctx) => {
    if (!b.fullName && !b.firstName) ctx.addIssue({ code: 'custom', path: ['fullName'], message: 'Full name is required' });
  });

const createUser = withName(userInput.extend({ password: passwordSchema }));
const updateUser = withName(userInput.extend({ password: z.preprocess(blank, passwordSchema.optional()) }));

const listUsers = listQuerySchema.extend({
  roleId: optionalId,
  grampanchayatId: optionalId,
  verification: z.enum(['pending', 'verified']).optional(),
});

module.exports = { passwordSchema, emailSchema, createUser, updateUser, listUsers, RE };
