export const MAX_LISTING_PHOTOS = 8;

export const canAddPhotos = (count: number) => count < MAX_LISTING_PHOTOS;

export const movePhotoIds = (ids: readonly number[], index: number, direction: -1 | 1) => {
  const nextIndex = index + direction;
  if (index < 0 || index >= ids.length || nextIndex < 0 || nextIndex >= ids.length) {
    return [...ids];
  }

  const next = [...ids];
  const current = next[index];
  const swap = next[nextIndex];
  if (current === undefined || swap === undefined) return next;
  next[index] = swap;
  next[nextIndex] = current;
  return next;
};
