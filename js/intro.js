// Intro popup: shows on first visit, reopenable from the "?" button.
(function () {
    const KEY = 'tbc-intro-seen';
    const modal = document.getElementById('introModal');
    if (!modal) return;

    function open() {
        modal.hidden = false;
        document.getElementById('introStart').focus();
    }

    function close() {
        modal.hidden = true;
        try { localStorage.setItem(KEY, '1'); } catch (e) { /* storage unavailable */ }
    }

    document.getElementById('introClose').addEventListener('click', close);
    document.getElementById('introStart').addEventListener('click', close);
    document.getElementById('aboutBtn').addEventListener('click', open);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });

    let seen = false;
    try { seen = localStorage.getItem(KEY) === '1'; } catch (e) { /* ignore */ }
    if (!seen) open();
})();
