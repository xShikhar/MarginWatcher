try {
  document.documentElement.dataset.mode =
    localStorage.getItem('mw-appearance') === 'dark' ? 'dark' : 'light'
} catch {}
