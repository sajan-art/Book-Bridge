import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Book } from '../models/Book.js';

export const DEMO_ACCOUNTS = {
  owner: {
    name: 'Demo Book Owner',
    email: 'owner@bookbridge.demo',
    password: 'DemoOwner123!',
    role: 'owner',
    location: 'Tansen, Palpa',
    bio: 'Software engineer in Tansen sharing clean programming & CS books with local students.',
    avatarUrl: '/covers/avatar-owner.svg',
    isDemo: true,
  },
  borrower: {
    name: 'Demo Student',
    email: 'student@bookbridge.demo',
    password: 'DemoStudent123!',
    role: 'borrower',
    location: 'Tansen, Palpa',
    bio: 'Undergraduate computer science student passionate about full-stack engineering.',
    avatarUrl: '/covers/avatar-student.svg',
    isDemo: true,
  },
};

function makeCoverSvg({ bg1, bg2, accent, tag, titleLines, author, edition }) {
  const escaped = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="36" y="${158 + idx * 38}" font-family="Georgia, serif" font-size="30" font-weight="700" fill="#FCFBF7">${escaped(line)}</text>`
    )
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 540" width="400" height="540">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="540" fill="url(#g)"/>
  <rect x="0" y="0" width="18" height="540" fill="#000" fill-opacity="0.18"/>
  <circle cx="340" cy="430" r="145" fill="${accent}" fill-opacity="0.14"/>
  <circle cx="340" cy="430" r="88" fill="${accent}" fill-opacity="0.16"/>
  <rect x="36" y="42" rx="14" ry="14" width="150" height="28" fill="#FCFBF7" fill-opacity="0.16"/>
  <text x="50" y="61" font-family="system-ui, sans-serif" font-size="11" font-weight="700" letter-spacing="1.4" fill="#FCFBF7">${escaped(tag.toUpperCase())}</text>
  ${titleSvg}
  <line x1="36" y1="${178 + titleLines.length * 38}" x2="128" y2="${178 + titleLines.length * 38}" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
  <text x="36" y="452" font-family="system-ui, sans-serif" font-size="16" font-weight="600" fill="#E9ECE7">${escaped(author)}</text>
  <text x="36" y="480" font-family="system-ui, sans-serif" font-size="12" fill="#D2DDD7">${escaped(edition)}</text>
  <text x="36" y="514" font-family="system-ui, sans-serif" font-size="10" letter-spacing="1.5" fill="#B7C9C0">BOOK BRIDGE · TANSEN, PALPA</text>
</svg>`;
}

function makeAvatarSvg({ bg, initials }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <rect width="120" height="120" rx="60" fill="${bg}"/>
  <text x="60" y="72" text-anchor="middle" font-family="system-ui, sans-serif" font-size="42" font-weight="700" fill="#FCFBF7">${initials}</text>
</svg>`;
}

function ensureDemoAssets() {
  fs.mkdirSync(env.coversDir, { recursive: true });
  const assets = {
    'clean-code.svg': makeCoverSvg({
      bg1: '#1B4332',
      bg2: '#0E291E',
      accent: '#95D5B2',
      tag: 'Programming',
      titleLines: ['Clean Code', 'Handbook'],
      author: 'Robert C. Martin',
      edition: 'Craftsmanship Edition',
    }),
    'pragmatic-dev.svg': makeCoverSvg({
      bg1: '#264653',
      bg2: '#152A32',
      accent: '#E9C46A',
      tag: 'Programming',
      titleLines: ['The Pragmatic', 'Programmer'],
      author: 'David Thomas & Andrew Hunt',
      edition: '20th Anniversary Edition',
    }),
    'algorithms.svg': makeCoverSvg({
      bg1: '#2D6A4F',
      bg2: '#143627',
      accent: '#D8F3DC',
      tag: 'Computer Science',
      titleLines: ['Grokking', 'Algorithms'],
      author: 'Aditya Bhargava',
      edition: 'Illustrated Guide',
    }),
    'designing-data.svg': makeCoverSvg({
      bg1: '#3A4F41',
      bg2: '#1F2B23',
      accent: '#F4A261',
      tag: 'Engineering',
      titleLines: ['Designing', 'Data-Intensive', 'Applications'],
      author: 'Martin Kleppmann',
      edition: 'Distributed Systems',
    }),
    'avatar-owner.svg': makeAvatarSvg({ bg: '#1B4332', initials: 'DO' }),
    'avatar-student.svg': makeAvatarSvg({ bg: '#40916C', initials: 'DS' }),
  };

  for (const [name, content] of Object.entries(assets)) {
    fs.writeFileSync(path.join(env.coversDir, name), content, 'utf8');
  }
}

export async function seedDemoData({ onlyIfEmpty = false } = {}) {
  ensureDemoAssets();

  if (onlyIfEmpty) {
    const existingBooks = await Book.countDocuments();
    const existingDemo = await User.countDocuments({ isDemo: true });
    if (existingDemo >= 2 && existingBooks > 0) {
      return { seeded: false, users: [], books: [] };
    }
  }

  const upsertUser = async (spec) => {
    let user = await User.findOne({ email: spec.email });
    if (!user) {
      const passwordHash = await bcrypt.hash(spec.password, 10);
      user = await User.create({
        name: spec.name,
        email: spec.email,
        passwordHash,
        role: spec.role,
        location: spec.location,
        bio: spec.bio,
        avatarUrl: spec.avatarUrl,
        isDemo: true,
      });
    }
    return user;
  };

  const owner = await upsertUser(DEMO_ACCOUNTS.owner);
  const borrower = await upsertUser(DEMO_ACCOUNTS.borrower);

  const demoBooks = [
    {
      title: 'Clean Code: A Handbook of Agile Software Craftsmanship',
      author: 'Robert C. Martin',
      coverImageUrl: '/covers/clean-code.svg',
      category: 'Programming',
      description:
        'A practical guide to writing readable, maintainable, and testable code. Ideal for students preparing for capstone projects, internships, and hackathons.',
      condition: 'Like New',
      location: 'Tansen, Palpa',
      maxBorrowDuration: 30,
      allowedDurations: [15, 30],
      securityDeposit: 500,
    },
    {
      title: 'The Pragmatic Programmer',
      author: 'David Thomas & Andrew Hunt',
      coverImageUrl: '/covers/pragmatic-dev.svg',
      category: 'Programming',
      description:
        'Timeless engineering advice covering debugging, orthogonality, tracer bullets, and taking ownership of your software craft.',
      condition: 'Good',
      location: 'Tansen, Palpa',
      maxBorrowDuration: 30,
      allowedDurations: [15, 30],
      securityDeposit: 400,
    },
    {
      title: 'Grokking Algorithms',
      author: 'Aditya Bhargava',
      coverImageUrl: '/covers/algorithms.svg',
      category: 'Computer Science',
      description:
        'An approachable, illustrated introduction to binary search, recursion, hash tables, graph algorithms, and dynamic programming.',
      condition: 'Like New',
      location: 'Butwal, Rupandehi',
      maxBorrowDuration: 15,
      allowedDurations: [15],
      securityDeposit: 300,
    },
    {
      title: 'Designing Data-Intensive Applications',
      author: 'Martin Kleppmann',
      coverImageUrl: '/covers/designing-data.svg',
      category: 'Engineering',
      description:
        'Deep dive into replication, partitioning, transactions, batch/stream processing, and reliable backend systems.',
      condition: 'New',
      location: 'Tansen, Palpa',
      maxBorrowDuration: 30,
      allowedDurations: [15, 30],
      securityDeposit: 750,
    },
  ];

  const createdBooks = [];
  for (const spec of demoBooks) {
    let book = await Book.findOne({ owner: owner._id, title: spec.title });
    if (!book) {
      book = await Book.create({
        owner: owner._id,
        ...spec,
        status: 'available',
        activeTransactionId: null,
      });
    }
    createdBooks.push(book);
  }

  return { seeded: true, users: [owner, borrower], books: createdBooks };
}
