const defaultAvatar = 'profile-avatar-default.webp';
const dialog = document.querySelector('#oc-profile-settings');
const appearance = document.querySelector('#oc-profile-appearance');
const account = document.querySelector('#oc-profile-account');
const status = dialog.querySelector('.oc-settings-status');
let displayedProfile = null;
let editingUid = '';
const cropFields = {
  avatarImage: { width: 300, height: 300, maxLength: 110_000 },
  bannerImage: { width: 1500, height: 520, maxLength: 285_000 }
};
const crops = new Map();

export function profileImage(value) {
  return typeof value === 'string' && /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(value) ? value : '';
}

export function renderProfileAppearance(name, profile, canEdit) {
  displayedProfile = profile;
  document.querySelector('#oc-profile-title').textContent = name || 'Профиль';
  document.querySelector('#oc-profile-settings-open').hidden = !canEdit;
  const bio = document.querySelector('#oc-profile-bio');
  bio.textContent = String(profile?.bio || '');
  bio.hidden = !bio.textContent;

  const avatar = document.querySelector('#oc-profile-avatar');
  const source = profileImage(profile?.avatarImage);
  avatar.classList.toggle('is-default', !source);
  if (avatar.getAttribute('src') !== (source || defaultAvatar)) avatar.src = source || defaultAvatar;

  const banner = document.querySelector('#oc-profile-banner');
  const artwork = banner.querySelector('.oc-profile-banner-image');
  const image = profileImage(profile?.bannerImage);
  banner.classList.toggle('has-custom-banner', Boolean(image));
  artwork.hidden = !image;
  if (image) {
    if (artwork.getAttribute('src') !== image) artwork.src = image;
    banner.style.setProperty('--oc-profile-banner-image', `url("${image}")`);
  } else {
    artwork.removeAttribute('src');
    banner.style.removeProperty('--oc-profile-banner-image');
  }
}

function preview(field, source) {
  const img = appearance.querySelector(`[data-preview="${field}"]`);
  if (source) img.src = source;
  else img.removeAttribute('src');
  img.hidden = !source;
}

function resetCrop(field) {
  crops.get(field)?.image?.close();
  crops.delete(field);
  const controls = appearance.querySelector(`[data-crop="${field}"]`);
  controls.hidden = true;
  controls.querySelectorAll('input').forEach(input => { input.value = input.defaultValue; });
}

function checkFile(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Выбери изображение JPEG, PNG или WebP.');
  }
  if (file.size > 6 * 1024 * 1024) throw new Error('Изображение должно весить до 6 МБ.');
}

function drawCrop(canvas, image, { x, y, zoom }) {
  const scale = Math.max(canvas.width / image.width, canvas.height / image.height) * zoom;
  const width = image.width * scale;
  const height = image.height * scale;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, (canvas.width - width) * x, (canvas.height - height) * y, width, height);
}

function adjustCrop(field) {
  const crop = crops.get(field);
  if (!crop?.image) return;
  const controls = appearance.querySelector(`[data-crop="${field}"]`);
  const read = axis => Number(controls.querySelector(`[data-crop-axis="${axis}"]`).value) / 100;
  const aspect = controls.querySelector('canvas').width / controls.querySelector('canvas').height;
  const imageAspect = crop.image.width / crop.image.height;
  crop.position = { x: read('x'), y: read('y'), zoom: read('zoom') };
  controls.querySelector('[data-crop-axis="x"]').disabled = imageAspect <= aspect && crop.position.zoom === 1;
  controls.querySelector('[data-crop-axis="y"]').disabled = imageAspect >= aspect && crop.position.zoom === 1;
  drawCrop(controls.querySelector('canvas'), crop.image, crop.position);
}

function encodeCrop(field) {
  const crop = crops.get(field);
  if (!crop?.image) throw new Error('Подожди, пока загрузится предпросмотр изображения.');
  const { width, height, maxLength } = cropFields[field];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  drawCrop(canvas, crop.image, crop.position);
  for (const quality of [0.83, 0.65, 0.45, 0.3]) {
    const encoded = profileImage(canvas.toDataURL('image/webp', quality));
    if (encoded && encoded.length <= maxLength) return encoded;
  }
  throw new Error('Изображение слишком большое после сжатия. Выбери другое.');
}

for (const [field, clear] of [['avatarImage', 'removeAvatar'], ['bannerImage', 'removeBanner']]) {
  const fileInput = appearance.elements.namedItem(field);
  const clearInput = appearance.elements.namedItem(clear);
  const controls = appearance.querySelector(`[data-crop="${field}"]`);
  const original = () => profileImage(displayedProfile?.[field]) || (field === 'avatarImage' ? defaultAvatar : '');

  controls.addEventListener('input', () => adjustCrop(field));
  fileInput.addEventListener('change', async () => {
    resetCrop(field);
    clearInput.checked = false;
    status.textContent = '';
    preview(field, original());
    const file = fileInput.files[0];
    if (!file) return;
    const crop = {};
    crops.set(field, crop);
    try {
      checkFile(file);
      const image = await createImageBitmap(file);
      if (crops.get(field) !== crop) { image.close(); return; }
      crop.image = image;
      preview(field, '');
      controls.hidden = false;
      adjustCrop(field);
    } catch (error) {
      if (crops.get(field) !== crop) return;
      resetCrop(field);
      fileInput.value = '';
      status.textContent = error.message;
    }
  });

  clearInput.addEventListener('change', () => {
    fileInput.value = '';
    resetCrop(field);
    preview(field, clearInput.checked ? (field === 'avatarImage' ? defaultAvatar : '') : original());
  });
}

document.querySelector('#oc-profile-settings-open').addEventListener('click', () => {
  const user = window.OC_APP_BRIDGE?.snapshot().currentUser;
  const info = window.OPED_DB?.personalAccountDetails();
  if (!user?.authenticated || info?.uid !== user.uid) return;
  editingUid = user.uid;
  appearance.reset();
  account.reset();
  status.textContent = '';
  appearance.elements.namedItem('bio').value = displayedProfile?.bio || '';
  account.elements.namedItem('nickname').value = user.nickname;
  account.elements.namedItem('email').value = info.email;
  preview('avatarImage', profileImage(displayedProfile?.avatarImage) || defaultAvatar);
  preview('bannerImage', profileImage(displayedProfile?.bannerImage));
  dialog.showModal();
});

document.querySelector('#oc-profile-settings-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  Object.keys(cropFields).forEach(resetCrop);
  appearance.reset();
  account.reset();
});

appearance.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = appearance.querySelector('[type="submit"]');
  const form = new FormData(appearance);
  const uid = editingUid;
  const avatar = form.get('avatarImage');
  const banner = form.get('bannerImage');
  submit.disabled = true;
  status.textContent = 'Сохраняю профиль…';
  try {
    const patch = { bio: String(form.get('bio') || '').trim().slice(0, 280) };
    if (form.has('removeAvatar')) patch.avatarImage = '';
    else if (avatar?.size) patch.avatarImage = encodeCrop('avatarImage');
    if (form.has('removeBanner')) patch.bannerImage = '';
    else if (banner?.size) patch.bannerImage = encodeCrop('bannerImage');
    const user = window.OC_APP_BRIDGE?.snapshot().currentUser;
    if (!user?.authenticated || user.uid !== uid) throw new Error('Аккаунт изменился. Открой настройки ещё раз.');
    const saved = await window.OC_APP_BRIDGE.saveProfilePatch(patch);
    if (window.OPED_DB?.currentUserUid() === uid) renderProfileAppearance(user.nickname, saved, true);
    status.textContent = 'Профиль сохранён.';
  } catch (error) {
    status.textContent = error?.code === 'permission-denied' ? 'Проверь, что вошёл в свой аккаунт.' : error.message;
  } finally {
    submit.disabled = false;
  }
});

account.addEventListener('submit', async event => {
  event.preventDefault();
  const form = new FormData(account);
  if (form.get('newPassword') !== form.get('confirmation')) {
    status.textContent = 'Новые пароли не совпадают.';
    return;
  }
  const submit = account.querySelector('[type="submit"]');
  submit.disabled = true;
  status.textContent = 'Меняю пароль…';
  try {
    await window.OPED_DB.changePersonalPassword(editingUid, form.get('currentPassword'), form.get('newPassword'));
    for (const name of ['currentPassword', 'newPassword', 'confirmation']) account.elements.namedItem(name).value = '';
    status.textContent = 'Пароль изменён.';
  } catch (error) {
    status.textContent = ['auth/invalid-credential', 'auth/wrong-password'].includes(error?.code)
      ? 'Текущий пароль не подошёл.' : 'Не удалось изменить пароль. Проверь подключение и повтори.';
  } finally {
    submit.disabled = false;
  }
});

document.querySelectorAll('.oc-filter-disclosure').forEach(button => {
  button.addEventListener('click', () => {
    button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
  });
});
