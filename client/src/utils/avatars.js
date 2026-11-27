/**
 * Canonical Cloudinary CDN URLs for Stride character avatars (`stride/avatars/`).
 */
export const MALE_AVATARS = [
  "https://res.cloudinary.com/dwagwbklz/image/upload/v1795769959/stride/avatars/male_01.jpg",
  "https://res.cloudinary.com/dwagwbklz/image/upload/v1795769962/stride/avatars/male_02.jpg",
  "https://res.cloudinary.com/dwagwbklz/image/upload/v1795769965/stride/avatars/male_03.jpg",
  "https://res.cloudinary.com/dwagwbklz/image/upload/v1795769998/stride/avatars/male_04.jpg",
];

export const FEMALE_AVATARS = [
  "https://res.cloudinary.com/dwagwbklz/image/upload/v1795770013/stride/avatars/female_01.jpg",
  "https://res.cloudinary.com/dwagwbklz/image/upload/v1779215291/stride/avatars/fuwsj6czu1mgoz8svbls.png",
];

export const ALL_AVATARS = [...MALE_AVATARS, ...FEMALE_AVATARS];

export const DEFAULT_AVATAR = FEMALE_AVATARS[1];
