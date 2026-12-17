const EXACT_RUNTIME = Object.freeze({
  vendorId: 0x0483,
  productId: 0x5740,
  manufacturerName: 'Synthux',
  productName: 'SpotykachX',
});

export function isSpotykachXRuntime(device) {
  // This VID/PID is shared. Only the complete USB runtime descriptor identifies X.
  return Boolean(device && Object.entries(EXACT_RUNTIME)
    .every(([field, expected]) => device[field] === expected));
}

export function selectSpotykachX(devices) {
  const matches = Array.from(devices || []).filter(isSpotykachXRuntime);
  // If multiple copies are attached, do not pick a target by array position.
  return matches.length === 1 ? matches[0] : null;
}

export function watchSpotykachX({ usb, normal, panel, dismissMenu }) {
  if (!usb || typeof usb.getDevices !== 'function' || !normal || !panel) return () => {};
  let generation = 0;
  let stopped = false;
  const refresh = async () => {
    const ticket = ++generation;
    let devices;
    try { devices = await usb.getDevices(); } catch { devices = []; }
    if (stopped || ticket !== generation) return;
    const x = selectSpotykachX(devices);
    if (x) dismissMenu?.();
    normal.hidden = Boolean(x);
    panel.hidden = !x;
  };
  usb.addEventListener('connect', refresh);
  usb.addEventListener('disconnect', refresh);
  void refresh();
  return () => {
    stopped = true;
    usb.removeEventListener('connect', refresh);
    usb.removeEventListener('disconnect', refresh);
  };
}

if (typeof document !== 'undefined') {
  watchSpotykachX({
    usb: navigator.usb,
    normal: document.querySelector('#gohoRegularDiskActions'),
    panel: document.querySelector('#spotykachXUpdateActions'),
    dismissMenu: () => {
      const menu = document.querySelector('#firmwareCascadeMenu');
      if (menu) menu.hidden = true;
      document.querySelector('#firmwareCascadeButton')?.setAttribute('aria-expanded', 'false');
    },
  });
}
