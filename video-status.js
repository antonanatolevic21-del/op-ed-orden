// A 204 means the source is not linked yet. Never download the actual video here.
const jobs = new Map();
const visibility = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (isIntersecting && target.isConnected) target.watch();
    else target.leave();
  }
});
function paint(job) {
  for (const el of job.views) {
    el.dataset.state = job.state;
    el.textContent = job.state === 'ready' ? '✓ Видео готово'
      : job.state === 'error' ? 'Не удалось проверить видео'
      : job.state === 'checking' ? 'Проверяем видео…'
      : job.stopped ? 'Видео пока не появилось' : 'Видео обрабатывается…';
    if (job.stopped && job.state !== 'ready') {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Проверить';
      retry.onclick = () => { job.stopped = false; job.state = 'checking'; paint(job); check(job); };
      el.append(retry);
    }
  }
}
async function check(job) {
  if (job.busy || job.stopped || !job.views.size || document.hidden) return;
  job.busy = true;
  try {
    const url = new URL('https://ordennom.ru/aboba-video');
    url.searchParams.set('source', job.file);
    const response = await (window.AbobaFetch || fetch)(url, {
      signal: AbortSignal.timeout(6500), cache:'no-store', credentials:'omit', redirect:'error'
    });
    if (response.status === 204) job.state = 'waiting';
    else {
      if (response.status !== 200) throw Error();
      const src = new URL((await response.json()).url);
      if (src.origin !== 'https://s3.twcstorage.ru' || !/^\/aboba-videos\/videos\/[a-f0-9]{64}\.webm$/.test(src.pathname)) throw Error();
      job.state = 'ready';
    }
  } catch { job.state = 'error'; }
  job.busy = false;
  const age = Date.now() - job.added;
  job.stopped = job.state === 'ready' || age > 900000;
  paint(job);
  if (!job.stopped && job.views.size) job.timer = setTimeout(() => check(job), age < 60000 ? 6000 : 30000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) for (const job of jobs.values()) {
    clearTimeout(job.timer);
    check(job);
  }
});
customElements.define('ab-video-status', class extends HTMLElement {
  connectedCallback() {
    this.setAttribute('role','status');
    this.textContent = 'Проверяем видео…';
    visibility.observe(this);
  }
  disconnectedCallback() { visibility.unobserve(this); this.leave(); }
  watch() {
    const file = this.dataset.file;
    if (this.job || !/^[\w.-]+\.webm$/i.test(file)) return;
    let job = jobs.get(file);
    if (!job) {
      job = {file, added:Number(this.dataset.added), state:'checking', views:new Set()};
      jobs.set(file, job);
    }
    this.job = job;
    clearTimeout(job.cleanup);
    job.views.add(this);
    paint(job);
    if (job.views.size === 1) check(job);
  }
  leave() {
    const job = this.job;
    if (!job) return;
    this.job = null;
    job.views.delete(this);
    if (!job.views.size) {
      clearTimeout(job.timer);
      job.cleanup = setTimeout(() => jobs.delete(job.file), 60000);
    }
  }
});
