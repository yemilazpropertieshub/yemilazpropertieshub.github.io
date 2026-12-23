import { useEffect } from 'react';

// Measure wrapped headers and navigation so anchor links land in the visible area.
export default function ViewportLayout() {
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    let observed = new Set();
    const measure = () => {
      frame = 0;
      const headers = [...document.querySelectorAll('.public-site > .public-nav, .portal-header, .login-portal-header, .main-area > .topbar, .roommate-header')];
      const sections = [...document.querySelectorAll('.portal-section-navigation')];
      const bottoms = [...document.querySelectorAll('.bottom-navigation')];
      const next = new Set([...headers, ...sections, ...bottoms]);
      for (const el of observed) if (!next.has(el)) resize.unobserve(el);
      for (const el of next) if (!observed.has(el)) resize.observe(el);
      observed = next;
      const height = (el) => el.getClientRects().length ? Math.ceil(el.getBoundingClientRect().height) : 0;
      const maxHeight = (els) => Math.max(0, ...els.map(height));
      for (const [name, value] of [
        ['--visible-header-height', maxHeight(headers)],
        ['--section-nav-height', maxHeight(sections)],
        ['--visible-bottom-height', maxHeight(bottoms)]
      ]) {
        const px = value + 'px';
        if (root.style.getPropertyValue(name) !== px) root.style.setProperty(name, px);
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(schedule);
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.getElementById('root'), { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      for (const name of ['--visible-header-height', '--section-nav-height', '--visible-bottom-height']) root.style.removeProperty(name);
    };
  }, []);
  return null;
}

