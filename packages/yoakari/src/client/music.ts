// The corner music player (components/Music.astro). It lives across page changes, so it is set up once.
// Where it was (track and time) is kept, so a full reload can carry on from there, paused.
import { effectOn } from './palette.ts';

type Track = { title: string; artist?: string; src: string; cover?: string };
const KEY = 'yoakari-music';

export function music() {
  const box = document.getElementById('yk-music');
  if (!box) return;
  const tracks = JSON.parse(box.dataset.tracks!) as Track[];
  const audio = box.querySelector('audio')!;
  const toggle = box.querySelector<HTMLButtonElement>('[data-m="toggle"]')!;
  const cover = toggle.querySelector('img')!;
  const title = box.querySelector('.m-title')!;
  const artist = box.querySelector('.m-artist')!;
  audio.volume = Number(box.dataset.volume);

  const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as { i?: number; t?: number };
  let at = saved.i !== undefined && saved.i < tracks.length ? saved.i : 0;

  const load = (i: number, time = 0) => {
    at = i;
    const t = tracks[i];
    audio.src = t.src;
    if (time) audio.addEventListener('loadedmetadata', () => (audio.currentTime = time), { once: true });
    title.textContent = t.title;
    artist.textContent = t.artist ?? '';
    cover.hidden = !t.cover;
    if (t.cover) cover.src = t.cover;
    box.classList.toggle('has-cover', !!t.cover);
  };
  const save = () => localStorage.setItem(KEY, JSON.stringify({ i: at, t: Math.floor(audio.currentTime) }));
  const play = () =>
    audio.play().catch((err: unknown) => {
      // a broken or unreachable file: say so on the player instead of sitting there silently
      box.classList.add('error');
      toggle.title = '这首放不了';
      throw err;
    });

  load(at, saved.t);
  toggle.addEventListener('click', () => {
    box.classList.remove('error');
    if (audio.paused) play();
    else audio.pause();
  });
  box.querySelector('[data-m="next"]')?.addEventListener('click', () => {
    const playing = !audio.paused;
    load((at + 1) % tracks.length);
    if (playing) play();
  });
  audio.addEventListener('ended', () => {
    load((at + 1) % tracks.length);
    if (tracks.length > 1) play();
  });
  audio.addEventListener('play', () => {
    box.classList.add('playing');
    toggle.setAttribute('aria-label', '暂停音乐');
    toggle.title = '暂停';
  });
  audio.addEventListener('pause', () => {
    box.classList.remove('playing');
    toggle.setAttribute('aria-label', '播放音乐');
    toggle.title = '播放';
    save();
  });
  let last = 0;
  audio.addEventListener('timeupdate', () => {
    box.style.setProperty('--p', String(audio.duration ? audio.currentTime / audio.duration : 0));
    if (audio.currentTime - last > 5 || audio.currentTime < last) {
      last = audio.currentTime;
      save();
    }
  });
  window.addEventListener('pagehide', save);

  // hidden (and quiet) when the visitor turns it off in the palette
  const sync = () => {
    const on = effectOn('music');
    box.hidden = !on;
    if (!on) audio.pause();
  };
  sync();
  document.addEventListener('yoakari:prefs', sync);
}
