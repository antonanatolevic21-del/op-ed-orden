// The audio service checks Origin on both metadata probes and playback.
// Select anonymous CORS before assigning src, including on detached probes.
(() => {
  const prototype = HTMLAudioElement.prototype;
  const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  if (!src?.set || Object.hasOwn(prototype, 'src')) return;
  Object.defineProperty(prototype, 'src', {
    ...src,
    set(value) {
      if (typeof value === 'string' &&
          value.startsWith('https://ordennom.ru/aboba-audio?') &&
          this.crossOrigin === null) {
        this.crossOrigin = 'anonymous';
      }
      src.set.call(this, value);
    }
  });
})();
