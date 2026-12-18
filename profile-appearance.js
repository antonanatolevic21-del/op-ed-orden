const defaultAvatar = 'profile-avatar-default.webp';
const dialog = document.querySelector('#oc-profile-settings');
const appearance = document.querySelector('#oc-profile-appearance');
const account = document.querySelector('#oc-profile-account');
const status = dialog.querySelector('.oc-settings-status');
let displayedProfile = null;
let editingUid = '';
const previewUrls = new Map();

function profileImage(value) {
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
  const background = profileImage(profile?.bannerImage);
  banner.style.backgroundImage = background ? `url("${background}")` : '';
}

function preview(field, source) {
  const img = appearance.querySelector(`[data-preview="${field}"]`);
  if (source) img.src = source;
  else img.removeAttribute('src');
  img.hidden = !source;
}

function clearPreviewUrl(field) {
  const url = previewUrls.get(field);
  if (url) URL.revokeObjectURL(url);
  previewUrls.delete(field);
}

function checkFile(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Выбери изображение JPEG, PNG или WebP.');
  }
  if (file.size > 6 * 1024 * 1024) throw new Error('Изображение должно весить до 6 МБ.');
}

async function encodeImage(file, width, height, maxLength) {
  checkFile(file);
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, width / image.width, height / image.height);
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.83, 0.65, 0.45, 0.3]) {
      const encoded = profileImage(canvas.toDataURL('image/webp', quality));
      if (encoded && encoded.length <= maxLength) return encoded;
    }
    throw new Error('Изображение слишком большое после сжатия. Выбери другое.');
  } finally {
    image.close();
  }
}

for (const [field, clear] of [['avatarImage', 'removeAvatar'], ['bannerImage', 'removeBanner']]) {
  const fileInput = appearance.elements.namedItem(field);
  const clearInput = appearance.elements.namedItem(clear);
  const original = () => profileImage(displayedProfile?.[field]) || (field === 'avatarImage' ? defaultAvatar : '');

  fileInput.addEventListener('change', () => {
    clearPreviewUrl(field);
    clearInput.checked = false;
    status.textContent = '';
    const file = fileInput.files[0];
    try {
      if (file) {
        checkFile(file);
        const url = URL.createObjectURL(file);
        previewUrls.set(field, url);
        preview(field, url);
      } else preview(field, original());
    } catch (error) {
      fileInput.value = '';
      preview(field, original());
      status.textContent = error.message;
    }
  });

  clearInput.addEventListener('change', () => {
    fileInput.value = '';
    clearPreviewUrl(field);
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
  previewUrls.forEach((_, field) => clearPreviewUrl(field));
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
    else if (avatar?.size) patch.avatarImage = await encodeImage(avatar, 300, 300, 110_000);
    if (form.has('removeBanner')) patch.bannerImage = '';
    else if (banner?.size) patch.bannerImage = await encodeImage(banner, 1500, 520, 285_000);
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
