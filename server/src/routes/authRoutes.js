import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { AppError, asyncHandler, isDuplicateKeyError } from '../utils/errors.js';

const router = express.Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  role: z.enum(['owner', 'borrower', 'both']).default('both'),
  location: z.string().trim().min(2).max(120).default('Tansen, Palpa'),
  bio: z.string().trim().max(300).optional().default(''),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  location: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(300).optional(),
});

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const data = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: data.email });
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    let user;
    try {
      user = await User.create({
        name: data.name,
        email: data.email,
        passwordHash,
        role: data.role,
        location: data.location,
        bio: data.bio,
        avatarUrl: '',
        isDemo: false,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
      }
      throw err;
    }

    const token = signToken(user);
    res.status(201).json({
      token,
      user: user.toJSON(),
    });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const data = loginSchema.parse(req.body);
    const user = await User.findOne({ email: data.email }).select('+passwordHash');
    if (!user) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(data.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const token = signToken(user);
    res.json({
      token,
      user: user.toJSON(),
    });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user.toJSON() });
  })
);

router.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const updates = updateProfileSchema.parse(req.body);
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    );
    res.json({ user: user.toJSON() });
  })
);

router.get(
  '/demo-accounts',
  asyncHandler(async (_req, res) => {
    const users = await User.find({ isDemo: true })
      .select('name email role location avatarUrl bio')
      .sort({ role: -1 });
    res.json({
      accounts: users.map((u) => ({
        _id: String(u._id),
        name: u.name,
        email: u.email,
        role: u.role,
        location: u.location,
        avatarUrl: u.avatarUrl,
        bio: u.bio,
      })),
      note: 'Development demo accounts only. See README.md for local demo credentials.',
    });
  })
);

export default router;
