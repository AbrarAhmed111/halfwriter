export const DARK = '(prefers-color-scheme: dark)'

/** Sets the look before the first paint, so the page never flashes. Runs on its own, before anything of ours has loaded. */
export const themeScript = (key: string) =>
  `(function(){var t;try{t=(JSON.parse(localStorage.getItem('${key}')||'{}').prefs||{}).theme}catch(e){}document.documentElement.dataset.theme=t==='light'||t==='dark'?t:matchMedia('${DARK}').matches?'dark':'light'})()`
