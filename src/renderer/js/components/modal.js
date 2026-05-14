export function openModal({ title, body, onSubmit, submitLabel = 'Uložit', onDelete = null }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `<h3 class="modal__title">${title}</h3>`;

  const bodyContainer = document.createElement('div');
  if (typeof body === 'string') bodyContainer.innerHTML = body;
  else bodyContainer.appendChild(body);
  modal.appendChild(bodyContainer);

  const actions = document.createElement('div');
  actions.className = 'modal__actions';
  actions.innerHTML = `
    ${onDelete ? '<button class="btn btn--danger" data-action="delete">Smazat</button>' : ''}
    <button class="btn btn--ghost" data-action="cancel">Zrušit</button>
    <button class="btn" data-action="submit">${submitLabel}</button>
  `;
  modal.appendChild(actions);

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  actions.querySelector('[data-action="cancel"]').addEventListener('click', close);
  actions.querySelector('[data-action="submit"]').addEventListener('click', async () => {
    try {
      await onSubmit(modal);
      close();
    } catch (err) {
      alert('Chyba: ' + err.message);
    }
  });
  if (onDelete) {
    actions.querySelector('[data-action="delete"]').addEventListener('click', async () => {
      if (confirm('Opravdu smazat?')) {
        await onDelete();
        close();
      }
    });
  }

  document.addEventListener('keydown', function escHandler(e) {
    if (e.key === 'Escape') { close(); document.removeEventListener('keydown', escHandler); }
  });

  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);
  return { modal, close };
}
