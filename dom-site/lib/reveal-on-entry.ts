// React 19 calls the returned cleanup when a panel leaves the page.
export function revealOnEntry(element: HTMLElement | null) {
  if (!element || !('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    element.classList.add('entered-view');
    observer.disconnect();
  });
  observer.observe(element);
  return () => observer.disconnect();
}
