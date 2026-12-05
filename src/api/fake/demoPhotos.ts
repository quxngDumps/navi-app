// Portraits for the demo workers, so the demo looks like a team of people and not a column of initials. Only used while
// the app runs on fake or demo data; a real account's workers show their own photo or their initial. The pictures are
// stock portraits from randomuser.me (free to use, fixed addresses), so they need a connection; offline the avatar
// falls back to the initial like any worker without a photo.
const BASE = 'https://randomuser.me/api/portraits';

const PHOTOS: Record<string, string> = {
  '860000000000001': `${BASE}/men/32.jpg`, // BV. Hùng
  '860000000000002': `${BASE}/women/44.jpg`, // GS. Lan
  '860000000000003': `${BASE}/men/22.jpg`, // KS. Quân
  '860000000000004': `${BASE}/women/26.jpg`, // CN. Thảo
  '860000000000005': `${BASE}/men/67.jpg`, // BV. Dũng
  '860000000000006': `${BASE}/men/45.jpg`, // KT. Phúc
  '860000000000007': `${BASE}/women/68.jpg`, // GS. Hạnh
};

let enabled = false;

/** The session says whether it is running on demo data. */
export const setDemoPhotos = (on: boolean) => { enabled = on; };

/** A demo portrait for this device, or undefined (real accounts, and anyone without one). */
export const demoPhotoFor = (id: string): string | undefined => (enabled ? PHOTOS[id] : undefined);
