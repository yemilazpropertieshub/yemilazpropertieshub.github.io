// Catch missing or stale application chunks before the interface mounts.
import('./main.jsx').catch(() => {
  window.dispatchEvent(new Event('yemilaz:startup-failed'));
});
