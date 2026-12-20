import { seedReviewer } from './reviewer-fixture';

seedReviewer(process.env.KDECK_REVIEW_URL ?? '', process.env.KDECK_REVIEW_PASSWORD ?? '',
  process.env.KDECK_REVIEW_LICENSE ?? '').then(() => {
  console.log('Isolated reviewer account created. Use password sign-in and normal desktop activation.');
}).catch(() => {
  console.error('Review fixture failed. Check the isolated database, empty account table and review credentials.');
  process.exitCode = 1;
});
