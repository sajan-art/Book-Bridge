import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 160,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['owner', 'borrower', 'both'],
      default: 'both',
      index: true,
    },
    avatarUrl: {
      type: String,
      default: '',
      trim: true,
    },
    location: {
      type: String,
      default: 'Tansen, Palpa',
      trim: true,
      maxlength: 120,
    },
    bio: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const User = mongoose.models.User || mongoose.model('User', userSchema);
