import { showToast, confirmDialog, promptDialog } from '../utils/dialogs';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../store';
import { Inbox, RefreshCw, CheckCircle2, RotateCcw, Archive as ArchiveIcon, Trash2, FileText, CheckSquare, X, Pencil } from 'lucide-react';
import Sortable from 'sortablejs';
import { useTranslation } from '../i18n';

function calcUrgency(deadline: string | null, today: string, thresholds: any) {
  if (!deadline) return 'none';
  const days = Math.round((new Date(deadline + 'T00:00:00').getTime() - new Date(today + 'T00:00:00').getTime()) / 86_400_000);
  if (days < 0) return 'overdue';
  if (days <= thresholds.red) return 'red';
  if (days <= thresholds.yellow) return 'yellow';
  if (days <= thresholds.green) return 'green';
  return 'none';
}

function formatDeadline(deadline: string, today: string, t: any) {
  const days = Math.round((new Date(deadline + 'T00:00:00').getTime() - new Date(today + 'T00:00:00').getTime()) / 86_400_000);
  if (days === 0) return t('date_today').toLowerCase();
  if (days === 1) return t('date_tomorrow').toLowerCase();
  if (days < 0) return t('reminders_overdue').replace('{days}', String(-days));
  if (days < 7) return t('reminders_in_days').replace('{days}', String(days));
  const [y, m, d] = deadline.split('-');
  return `${d}/${m}/${y}`;
}

const KanbanCol = ({ status, label, items, onCardClick, t }: any) => {
  const listRef = useRef<HTMLDivElement>(null);
  const { todayIso, config, getAreas, storeEnabled, refreshAll } = useStore();
  const areas = getAreas();
  const thresholds = config?.urgencyThresholds || { red: 1, yellow: 7, green: 14 };

  useEffect(() => {
    if (!listRef.current) return;
    const sortable = Sortable.create(listRef.current, {
      group: 'kanban',
      animation: 250,
      easing: 'cubic-bezier(1, 0, 0, 1)',
      ghostClass: 'kanban-card--ghost',
      dragClass: 'kanban-card--drag',
      delay: window.matchMedia('(pointer: coarse)').matches ? 200 : 0, // touch delay
      delayOnTouchOnly: true,
      dataIdAttr: 'data-id',
      onEnd: async (evt: any) => {
        const itemEl = evt.item;
        const oldParent = evt.from;
        const newParent = evt.to;
        
        // React doesn't like it when SortableJS mutates the DOM tree behind its back.
        // If the item was moved to a different column, we must put it back exactly where it was
        // in the DOM before we trigger the React state update. This prevents the 'removeChild' crash.
        if (oldParent && newParent && oldParent !== newParent) {
          if (evt.oldIndex !== undefined) {
            const children = Array.from(oldParent.children);
            if (evt.oldIndex >= children.length) {
              oldParent.appendChild(itemEl);
            } else {
              oldParent.insertBefore(itemEl, children[evt.oldIndex]);
            }
          }
        }

        const id = itemEl.dataset.id;
        const targetCol = newParent.closest('.kanban__col');
        if (!targetCol) return;
        const newStatus = targetCol.dataset.status;
        if (!newStatus || newStatus === status) return;
        try {
          if (storeEnabled) {
            await window.api.store.updateTask(id, { status: newStatus });
          } else {
            await window.api.reminders.update(id, { status: newStatus });
          }
          await refreshAll();
        } catch (err: any) {
          showToast('Chyba: ' + err.message, 'error');
          refreshAll();
        }
      },
    });
    return () => sortable.destroy();
  }, [status, storeEnabled, refreshAll]);

  
  const handleOpenNote = (e: React.MouseEvent, r: any) => {
    e.stopPropagation();
    window.dispatchEvent(new CustomEvent('switch-tab', { detail: { tab: 'notes' } }));
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('open-note-for-task', { detail: { title: r.title, area: r.area } }));
    }, 50);
  };

  const handleQuickArchive = async (e: React.MouseEvent, r: any) => {
    e.stopPropagation();
    try {
      if (storeEnabled) {
        await window.api.store.updateTask(r.id, { status: 'archived' });
      } else {
        await window.api.reminders.update(r.id, { status: 'archived' });
      }
      refreshAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleQuickDelete = async (e: React.MouseEvent, r: any) => {
    e.stopPropagation();
    if (!(await confirmDialog(t('action_delete') + ` "${r.title}"?`))) return;
    try {
      if (storeEnabled) {
        await window.api.store.removeTask(r.id);
      } else {
        await window.api.reminders.remove(r.id);
      }
      refreshAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const toggleDone = async (e: React.MouseEvent, r: any) => {
    e.stopPropagation();
    const newStatus = r.status === 'done' ? 'todo' : 'done';
    try {
      if (storeEnabled) {
        await window.api.store.updateTask(r.id, { status: newStatus });
      } else {
        await window.api.reminders.update(r.id, { status: newStatus });
      }
      refreshAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="kanban__col" data-status={status}>
      <div className="kanban__col-header">
        <span>{label}</span>
        <span className="kanban__col-count">{items.length}</span>
      </div>
      <div ref={listRef} style={{ minHeight: '100px' }}>
        {items.map((r: any) => {
          const urgency = calcUrgency(r.deadline, todayIso, thresholds);
          const area = areas.find((a: any) => a.key === r.area);
          const isDone = r.status === 'done';
          return (
            <div 
              key={r.id} 
              className={`reminder-card hover-actions-container ${isDone ? 'done' : ''}`} 
              data-id={r.id} 
              data-urgency={urgency}
              onClick={() => onCardClick(r)}
            >
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="reminder-card__title">{r.title}</div>
                  <div className="reminder-card__meta" style={{ marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span>{area ? area.label : ''}</span>
                    <span>{r.deadline ? formatDeadline(r.deadline, todayIso, t) : ''}</span>
                    {r.subtasks && r.subtasks.length > 0 && (
                      <span style={{ fontSize: '11px', color: 'var(--text-dimmed)', background: 'var(--bg-body)', padding: '2px 6px', borderRadius: '4px' }}>
                        <CheckSquare size={10} style={{marginRight: "4px"}}/> {r.subtasks.filter((s: any) => s.done).length}/{r.subtasks.length}
                      </span>
                    )}
                  </div>
                </div>
                <div className="hover-actions" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: '6px', marginTop: '6px', marginRight: '-4px', marginBottom: '-4px' }}>
                  <button className="hover-action-btn hover-action-btn--success" onClick={(e) => toggleDone(e, r)} title={isDone ? t('action_undo') : t('action_finish')}>{isDone ? <RotateCcw size={14}/> : <CheckCircle2 size={14}/>}</button>
                  <button className="hover-action-btn" onClick={(e) => { e.stopPropagation(); onCardClick(r); }} title={t('action_edit')}><Pencil size={14}/></button>
                  <button className="hover-action-btn" onClick={(e) => handleQuickArchive(e, r)} title={t('action_archive')}><ArchiveIcon size={14}/></button>
                  <button className="hover-action-btn hover-action-btn--danger" onClick={(e) => handleQuickDelete(e, r)} title={t('action_delete')}><Trash2 size={14}/></button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default function Reminders() {
  const { reminders, storeTasks, storeEnabled, getAreas, refreshAll, areaFilterMode, selectedAreas } = useStore();
  const areas = getAreas();
  const { t } = useTranslation();
  const [modalData, setModalData] = useState<any>(null); // null if closed, {} if new, or item
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const taskSource = storeEnabled ? storeTasks : reminders;
  
  const filtered = selectedAreas.length === 0
    ? taskSource
    : taskSource.filter(t => {
        const isSelected = selectedAreas.includes(t.area || '_none');
        return areaFilterMode === 'inclusive' ? isSelected : !isSelected;
      });

  const getItems = (status: string) => {
    let items = filtered.filter(r => r.status === status);
    if (status === 'done') {
      const cutoff = Date.now() - 7 * 86_400_000;
      items = items.filter(r => !r.completedAt || new Date(r.completedAt).getTime() > cutoff);
    }
    items.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
    return items;
  };

  const handleEdit = (r: any) => {
    setModalData(r);
    setIsModalOpen(true);
  };

  const handleAdd = () => {
    setModalData({ title: '', area: '', deadline: '', status: 'todo', notes: '' });
    setIsModalOpen(true);
  };

  const saveModal = async () => {
    const isNew = !modalData.id;
    setIsSaving(true);
    try {
      if (isNew) {
        if (storeEnabled && window.api?.store) {
          await window.api.store.createTask({ ...modalData, type: 'reminder' });
        } else {
          await window.api.reminders.add(modalData);
        }
      } else {
        if (storeEnabled && window.api?.store) {
          await window.api.store.updateTask(modalData.id, modalData);
        } else {
          await window.api.reminders.update(modalData.id, modalData);
        }
      }
      setIsModalOpen(false);
      refreshAll();
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const deleteModal = async () => {
    if (!modalData.id) return;
    try {
      if (storeEnabled && window.api?.store) {
        await window.api.store.removeTask(modalData.id);
      } else {
        await window.api.reminders.remove(modalData.id);
      }
      setIsModalOpen(false);
      refreshAll();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  return (
    <>
      <div className="kanban">
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginBottom: '16px' }}>
          <button className="btn btn--sm" onClick={handleAdd}>+ {t('reminders_new')}</button>
        </div>
        <div className="kanban__cols">
          <KanbanCol status="todo" label={<div style={{display:"flex", alignItems:"center", gap:"6px"}}><Inbox size={16}/> To Do</div>} items={getItems('todo')} onCardClick={handleEdit} t={t} />
          <KanbanCol status="doing" label={<div style={{display:"flex", alignItems:"center", gap:"6px"}}><RefreshCw size={16}/> Doing</div>} items={getItems('doing')} onCardClick={handleEdit} t={t} />
          <KanbanCol status="done" label={<div style={{display:"flex", alignItems:"center", gap:"6px"}}><CheckCircle2 size={16}/> Done</div>} items={getItems('done')} onCardClick={handleEdit} t={t} />
        </div>
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <motion.div 
            className="modal-backdrop" 
            onClick={(e) => e.target === e.currentTarget && setIsModalOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <motion.div 
              className="modal"
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', damping: 25, stiffness: 400 }}
            >
              <h3 className="modal__title">{!modalData.id ? t('reminders_new') : t('reminders_edit')}</h3>
            
            <div className="modal__row">
              <label>{t('reminders_title')}</label>
              <input 
                className="input" 
                value={modalData.title} 
                onChange={e => setModalData({...modalData, title: e.target.value})}
              />
            </div>
            
            <div className="modal__row">
              <label>{t('settings_areas')}</label>
              <select 
                className="select" 
                value={modalData.area || ''}
                onChange={e => setModalData({...modalData, area: e.target.value || null})}
              >
                <option value="">{t('task_no_area')}</option>
                {areas.map((a: any) => (
                  <option key={a.key} value={a.key}>{a.label}</option>
                ))}
              </select>
            </div>
            
            <div className="modal__row">
              <label>Deadline</label>
              <input 
                type="datetime-local" 
                className="input" 
                value={modalData.deadline ? (modalData.deadline.length === 10 ? `${modalData.deadline}T12:00` : modalData.deadline) : ''} 
                onChange={e => setModalData({...modalData, deadline: e.target.value || null})}
              />
              <div style={{ display: 'flex', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
                <button type="button" className="quick-date-btn" onClick={() => {
                  const d = new Date(); d.setHours(12, 0, 0, 0);
                  const pad = (n: number) => n.toString().padStart(2, '0');
                  setModalData({...modalData, deadline: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T12:00`});
                }}>{t('date_today')}</button>
                <button type="button" className="quick-date-btn" onClick={() => {
                  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(12, 0, 0, 0);
                  const pad = (n: number) => n.toString().padStart(2, '0');
                  setModalData({...modalData, deadline: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T12:00`});
                }}>{t('date_tomorrow')}</button>
                <button type="button" className="quick-date-btn" onClick={() => {
                  const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(12, 0, 0, 0);
                  const pad = (n: number) => n.toString().padStart(2, '0');
                  setModalData({...modalData, deadline: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T12:00`});
                }}>{t('reminders_in_week')}</button>
                <button type="button" className="quick-date-btn" onClick={() => {
                  const d = new Date(); d.setDate(d.getDate() + 14); d.setHours(12, 0, 0, 0);
                  const pad = (n: number) => n.toString().padStart(2, '0');
                  setModalData({...modalData, deadline: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T12:00`});
                }}>{t('reminders_in_14_days')}</button>
              </div>
            </div>
            
            <div className="modal__row">
              <label>Status</label>
              <select 
                className="select" 
                value={modalData.status}
                onChange={e => setModalData({...modalData, status: e.target.value})}
              >
                <option value="todo">To Do</option>
                <option value="doing">Doing</option>
                <option value="done">Done</option>
              </select>
            </div>
            
            <div className="modal__row">
              <label>{t('reminders_notes')}</label>
              <textarea 
                className="input" 
                rows={4} 
                value={modalData.notes || ''}
                onChange={e => setModalData({...modalData, notes: e.target.value})}
              />
            </div>

            <div className="modal__row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <label>{t('reminders_subtasks')}</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '8px' }}>
                {(modalData.subtasks || []).map((st: any, i: number) => (
                  <div key={i} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input type="checkbox" checked={st.done} onChange={e => {
                      const stNew = modalData.subtasks.map((s: any, idx: number) => idx === i ? { ...s, done: e.target.checked } : s);
                      setModalData({...modalData, subtasks: stNew});
                    }} />
                    <input className="input" style={{ flex: 1, fontSize: '13px', padding: '6px' }} value={st.title} onChange={e => {
                      const stNew = modalData.subtasks.map((s: any, idx: number) => idx === i ? { ...s, title: e.target.value } : s);
                      setModalData({...modalData, subtasks: stNew});
                    }} placeholder={t('reminders_subtask_title')} />
                    <button className="btn btn--ghost btn--sm" style={{ padding: '0 8px', color: 'var(--urgency-red)', display: 'flex', alignItems: 'center' }} onClick={() => {
                      const stNew = modalData.subtasks.filter((_: any, idx: number) => idx !== i);
                      setModalData({...modalData, subtasks: stNew});
                    }}><X size={14} /></button>
                  </div>
                ))}
              </div>
              <button className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => {
                setModalData({...modalData, subtasks: [...(modalData.subtasks || []), { id: crypto.randomUUID(), title: '', done: false }]});
              }}>+ {t('reminders_add_subtask')}</button>
            </div>
            
            <div className="modal__actions">
              {modalData.id && <button className="btn btn--danger btn--ghost" onClick={deleteModal}>{t('action_delete')}</button>}
              <button className="btn btn--ghost" onClick={() => setIsModalOpen(false)} disabled={isSaving}>{t('action_cancel')}</button>
              <button className="btn" onClick={saveModal} disabled={isSaving}>{isSaving ? t('action_saving') : (!modalData.id ? t('action_add') : t('action_save'))}</button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
