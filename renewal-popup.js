'use strict';

/* ══ 2027 리뉴얼 안내 팝업 ══
   - 2027-01-01 00:00 (한국 시간) 이후에는 자동으로 표시되지 않음
   - "오늘 하루 보지 않기": 그날 자정까지 숨김 */
(() => {
  const END_AT = new Date('2027-01-01T00:00:00+09:00').getTime();
  const KEY = 'rb-renewal-popup-hide-until';
  const popup = document.querySelector('[data-renewal-popup]');
  if (!popup || Date.now() >= END_AT) return;

  let hideUntil = 0;
  try { hideUntil = Number(localStorage.getItem(KEY)) || 0; } catch (e) { /* 저장소 차단 시 무시 */ }
  if (Date.now() < hideUntil) return;

  /* 실제로 보이는 화면 크기에 맞춤 (페이지가 화면보다 넓어도 팝업이 잘리지 않게) */
  const vv = window.visualViewport;
  const fit = () => {
    if (!vv) return;
    popup.style.setProperty('--rb-vw', vv.width + 'px');
    popup.style.setProperty('--rb-vh', vv.height + 'px');
    popup.style.transform = `translate(${vv.offsetLeft}px, ${vv.offsetTop}px)`;
  };
  fit();
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);

  const lastFocus = document.activeElement;
  const close = () => {
    popup.hidden = true;
    vv?.removeEventListener('resize', fit);
    vv?.removeEventListener('scroll', fit);
    document.removeEventListener('keydown', onKey);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  };
  const onKey = e => { if (e.key === 'Escape') close(); };

  popup.querySelector('[data-popup-close]').addEventListener('click', close);
  popup.querySelector('[data-popup-today]').addEventListener('click', () => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    try { localStorage.setItem(KEY, String(midnight.getTime())); } catch (e) { /* 무시 */ }
    close();
  });
  popup.addEventListener('click', e => { if (e.target === popup) close(); });
  document.addEventListener('keydown', onKey);

  popup.hidden = false;
  popup.querySelector('[data-popup-close]').focus();
})();
