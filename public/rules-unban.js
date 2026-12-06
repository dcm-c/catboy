// rules.html#unbanCollapse / #unbanStatusCollapse: közvetlenül kinyitja az unban-kérelmet, illetve az állapot-ellenőrzőt (a CSP miatt külön fájlban, nem beágyazva)
document.addEventListener('DOMContentLoaded', function () {
    if ((location.hash !== '#unbanCollapse' && location.hash !== '#unbanStatusCollapse') || !window.bootstrap) return;
    var box = document.getElementById(location.hash.slice(1));
    if (!box) return;
    window.bootstrap.Collapse.getOrCreateInstance(box, { toggle: false }).show();
    box.scrollIntoView({ block: 'center' });
});
