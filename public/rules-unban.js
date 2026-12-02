// rules.html#unbanCollapse: közvetlenül kinyitja az unban-kérelmet (a CSP miatt külön fájlban, nem beágyazva)
document.addEventListener('DOMContentLoaded', function () {
    if (location.hash !== '#unbanCollapse' || !window.bootstrap) return;
    var box = document.getElementById('unbanCollapse');
    if (!box) return;
    window.bootstrap.Collapse.getOrCreateInstance(box, { toggle: false }).show();
    box.scrollIntoView({ block: 'center' });
});
