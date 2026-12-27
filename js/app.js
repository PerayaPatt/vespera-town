// Installing the town as an app, and keeping its files so that it also opens without internet.

const install = document.getElementById('install');
let offer = null;

// The browser says when the town can be installed. Safari has its own menu for this and never says it.
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event;
  install.hidden = false;
});
addEventListener('appinstalled', () => { install.hidden = true; });
// An offer works only once. After a "no" the browser may send a new one.
install.addEventListener('click', () => {
  install.hidden = true;
  offer.prompt();
});

// Called when the town is ready: sends the list of files that this page used to sw.js, which keeps a copy.
export async function keepFiles() {
  if (!navigator.serviceWorker) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    const { active } = await navigator.serviceWorker.ready;
    await document.fonts.ready;
    const links = [...document.querySelectorAll('link[href]')].map((link) => link.href);
    const used = performance.getEntriesByType('resource').map((entry) => entry.name);
    const own = [...links, ...used].filter((url) => url.startsWith(new URL('.', location).href));
    active.postMessage([...new Set([new URL('.', location).href, ...own])]);
  } catch (error) {
    console.warn('The town will not open without internet.', error);
  }
}
