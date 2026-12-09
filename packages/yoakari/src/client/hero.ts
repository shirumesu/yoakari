// The home hero: a slideshow through `hero.image` + `hero.slides`, and a background video. Both stay still
// with reduced motion (the first image shows).
import { motionReduced } from './palette.ts';

export function heroMotion() {
  const art = document.querySelector<HTMLElement>('#yk-hero .hero-art');
  if (!art) return () => {};
  const stops: Array<() => void> = [];

  const video = art.querySelector<HTMLVideoElement>('.hero-video');
  if (video) {
    const sync = () => {
      if (motionReduced() || document.hidden) {
        video.pause();
        return;
      }
      video.preload = 'auto';
      video.play().then(() => video.classList.add('playing'), (err: unknown) => {
        // autoplay refused (power saving, data saver…): the image underneath stays, which is the intended look
        console.info('yoakari: hero video did not start', err);
      });
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('yoakari:prefs', sync);
    stops.push(() => {
      document.removeEventListener('visibilitychange', sync);
      document.removeEventListener('yoakari:prefs', sync);
    });
  }

  const slides = [...art.querySelectorAll<HTMLImageElement>('.hero-img.slide')];
  if (slides.length) {
    // slot 0 is the base image underneath; slot n shows slides[n - 1] on top of it
    const count = slides.length + 1;
    let at = art.dataset.shuffle !== undefined ? Math.floor(Math.random() * count) : 0;
    const show = (n: number) => slides.forEach((s, i) => s.classList.toggle('on', i === n - 1));
    show(at);
    const every = Number(art.dataset.interval) * 1000;
    const timer = window.setInterval(() => {
      if (motionReduced() || document.hidden) return;
      at = (at + 1) % count;
      const next = slides[at - 1];
      // wait for the next picture to be there before fading to it
      if (next && !next.complete) next.decode().then(() => show(at));
      else show(at);
    }, every);
    stops.push(() => clearInterval(timer));
  }
  return () => stops.forEach((s) => s());
}
