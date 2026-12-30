/* Vstupný kód. Po úspechu sa načíta tá istá adresa, takže pozvánka aj QR tabletu fungujú ďalej. */
document.querySelector('#gate').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.querySelector('#gateErr');
  err.textContent = '';
  try {
    const r = await fetch('/vstup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: e.target.elements.code.value }) });
    const d = await r.json();
    if (d.ok) return location.reload();
    err.textContent = d.error;
  } catch (x) {
    err.textContent = 'Server neodpovedá, skús znova.';
  }
  e.target.elements.code.select();
});
