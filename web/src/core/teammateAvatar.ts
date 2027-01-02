const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

/** The round photo or emoji in front of a teammate's name on the map, or a plain dot without one. */
export function createTeammateAvatar(color: string, avatar?: string): HTMLElement {
  if (avatar && PHOTO.test(avatar)) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = avatar;
    img.style.cssText =
      'width:24px;height:24px;margin:-1px 0 -1px -5px;border-radius:9999px;object-fit:cover;flex-shrink:0;box-sizing:border-box;';
    img.style.border = `2px solid ${color}`;
    return img;
  }
  const el = document.createElement('span');
  if (avatar && avatar.length <= 32 && !avatar.startsWith('data:')) {
    el.textContent = avatar;
    el.style.cssText =
      'width:24px;height:24px;margin:-1px 0 -1px -5px;border-radius:9999px;flex-shrink:0;' +
      'display:inline-flex;align-items:center;justify-content:center;font-size:14px;line-height:1;';
  } else {
    el.style.cssText = 'width:8px;height:8px;border-radius:9999px;flex-shrink:0;';
  }
  el.style.backgroundColor = color;
  return el;
}
