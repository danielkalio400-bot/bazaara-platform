(async function () {
  const label = document.getElementById('status');

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();

      for (const registration of registrations) {
        const scope = new URL(registration.scope);

        if (scope.origin === location.origin && scope.pathname === '/') {
          await registration.unregister();
        }
      }
    }

    if ('caches' in window) {
      const keys = await caches.keys();

      await Promise.all(
        keys.filter(key => key.startsWith('bchat-shell-'))
          .map(key => caches.delete(key))
      );
    }

    label.textContent = 'Opening BChat...';
    location.replace('/?bchatRepair=' + Date.now() + '#tab=chats');
  } catch (error) {
    label.textContent = 'Browser refresh failed. ' +
      (error instanceof Error ? error.message : String(error));
  }
})();