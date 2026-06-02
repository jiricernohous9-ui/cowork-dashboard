import { showToast, confirmDialog, promptDialog } from '../utils/dialogs';
import React, { useState, useEffect, useRef } from 'react';
import { Pin, Archive, Trash2, List, PanelLeft, PanelLeftClose, FileText, Download } from 'lucide-react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Sortable from 'sortablejs';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { Bold, Italic, CheckSquare as CheckSquareIcon } from 'lucide-react';

import { useStore } from '../store';
import { fmtDate } from '../utils/helpers';

function getPreview(html: string, t: any) {
  if (!html) return { title: t('notes_new'), preview: t('notes_no_text') };
  let text = html.replace(/<br[^>]*>/gi, '\n');
  text = text.replace(/<\/(div|p|h1|h2|h3|h4|h5|h6|li)>/gi, '\n');
  text = text.replace(/<[^>]+>/g, '');
  text = text.replace(/&nbsp;/g, ' ');
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const title = lines[0] || t('notes_new');
  const preview = lines.slice(1).join(' ').slice(0, 120);
  return { title, preview };
}



import { useTranslation } from '../i18n';

export default function Notes() {
  const { notes, storeNotes, storeEnabled, getAreas, refreshAll, areaFilterMode, selectedAreas } = useStore();
  const areas = getAreas();
  const { t } = useTranslation();
  
  const [searchQuery, setSearchQuery] = useState('');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  
  const notesSource = storeEnabled ? storeNotes : notes;
  const activeNotes = notesSource.filter(n => n.status !== 'archived');
  
  const areaFiltered = selectedAreas.length === 0
    ? activeNotes
    : activeNotes.filter(n => {
        const isSelected = selectedAreas.includes(n.area || '_none');
        return areaFilterMode === 'inclusive' ? isSelected : !isSelected;
      });

  const filtered = !searchQuery 
    ? areaFiltered
    : areaFiltered.filter(n => {
        const p = getPreview(n.body, t);
        return p.title.toLowerCase().includes(searchQuery.toLowerCase()) || (n.body || '').toLowerCase().includes(searchQuery.toLowerCase());
      });

  // Editor state
  const [editorData, setEditorData] = useState<any>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const editor = useEditor({
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Image,
      Placeholder.configure({ placeholder: 'Začni psát obsah poznámky...' })
    ],
    content: '',

    editorProps: {
      handleDrop: function(view, event, slice, moved) {
        if (!moved && event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]) {
          const file = event.dataTransfer.files[0];
          if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = async (e) => {
              try {
                const base64 = e.target.result.split(',')[1];
                let url;
                if (window.api?.notes?.saveImage) {
                   url = await window.api.notes.saveImage({ filename: file.name, data: base64 });
                }
                if (url) {
                   // Ensure url points to the correct local path for markdown preview if needed,
                   // but usually the main process returns a relative path like 'assets/xxx.png'
                   // For the renderer to display it, we might need a custom protocol like 'asset://' or absolute path.
                   // Wait, the existing markdown viewer just uses standard img tags. Let's insert the absolute path for now.
                   // Actually, if it's 'assets/xxx.png', we might need to prepend the vault path.
                   // Let's just insert what saveImage returns.
                   const { schema } = view.state;
                   const coordinates = view.posAtCoords({ left: event.clientX, top: event.clientY });
                   const node = schema.nodes.image.create({ src: url });
                   const transaction = view.state.tr.insert(coordinates.pos, node);
                   view.dispatch(transaction);
                }
              } catch (err) {
                console.error("Image upload failed", err);
              }
            };
            reader.readAsDataURL(file);
            return true; // handled
          }
        }
        return false;
      },
      handlePaste: function(view, event, slice) {
        if (event.clipboardData && event.clipboardData.files && event.clipboardData.files[0]) {
          const file = event.clipboardData.files[0];
          if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = async (e) => {
              try {
                const base64 = e.target.result.split(',')[1];
                let url;
                if (window.api?.notes?.saveImage) {
                   url = await window.api.notes.saveImage({ filename: file.name || 'pasted-image.png', data: base64 });
                }
                if (url) {
                   const { schema } = view.state;
                   const node = schema.nodes.image.create({ src: url });
                   const transaction = view.state.tr.replaceSelectionWith(node);
                   view.dispatch(transaction);
                }
              } catch (err) {
                console.error("Image paste failed", err);
              }
            };
            reader.readAsDataURL(file);
            return true; // handled
          }
        }
        return false;
      }
    },
    onUpdate: ({ editor }) => {
      setEditorData((prev: any) => ({ ...prev, body: editor.getHTML() }));
    }
  });


  // Auto-select first note if none selected
  useEffect(() => {
    if (!activeNoteId && filtered.length > 0) {
      setActiveNoteId(filtered[0].id);
    }
  }, [filtered, activeNoteId]);

  
  // Global event listener for opening a note from a task
  useEffect(() => {
    const handleOpenNoteForTask = async (e: any) => {
      const { title, area } = e.detail;
      // Find existing note
      const existing = notesSource.find((n: any) => n.title === title);
      if (existing) {
        setActiveNoteId(existing.id);
      } else {
        // Create new note
        try {
          let created;
          if (storeEnabled && window.api?.store) {
            created = await window.api.store.createNote({ title, area: area || null, body: `# ${title}\n\n` });
          } else {
            created = await window.api.notes.add({ title, area: area || null, body: `# ${title}\n\n` });
          }
          await refreshAll();
          setActiveNoteId(created.id);
        } catch (err: any) {
          showToast(err.message, 'error');
        }
      }
    };
    window.addEventListener('open-note-for-task', handleOpenNoteForTask);
    return () => window.removeEventListener('open-note-for-task', handleOpenNoteForTask);
  }, [notesSource, storeEnabled, refreshAll]);

  // Sync editor data when active note changes
  useEffect(() => {
    if (activeNoteId === 'draft') return; // Handled by handleAdd
    if (activeNoteId) {
      setEditorData((prev: any) => {
        if (prev && prev.id === activeNoteId) return prev; // Do not overwrite active note on refresh
        const n = notesSource.find((n: any) => n.id === activeNoteId);
        if (n) {
          setTimeout(() => {
            if (editor && editor.getHTML() !== n.body) {
              editor.commands.setContent(n.body || '');
            }
          }, 0);
          return { ...n };
        }
        return prev;
      });
    } else {
      setEditorData(null);
    }
  }, [activeNoteId, notesSource, editor]);

  // Auto-save logic
  useEffect(() => {
    if (!editorData || !editorData.id) return;

    if (editorData.id === 'draft') {
      const hasContent = editorData.title.trim() !== '' || (editorData.body && editorData.body !== '<p></p>');
      if (hasContent && !isSaving) {
        const timer = setTimeout(async () => {
          setIsSaving(true);
          try {
            let created;
            const payload = {
              title: editorData.title || 'Nová poznámka',
              body: editorData.body,
              area: editorData.area || null
            };
            if (storeEnabled && window.api?.store) {
              created = await window.api.store.createNote(payload);
            } else {
              created = await window.api.notes.add(payload);
            }
            if (created && created.id) {
              setEditorData(prev => ({ ...prev, id: created.id }));
              setActiveNoteId(created.id);
              await refreshAll();
            }
          } catch (e) {
            console.error("Draft save failed", e);
          } finally {
            setIsSaving(false);
          }
        }, 800);
        return () => clearTimeout(timer);
      }
      return;
    }

    const sourceData = notesSource.find((n: any) => n.id === editorData.id);
    if (!sourceData) return;
    
    // Only save if content actually changed
    if (sourceData.title === editorData.title && sourceData.body === editorData.body && sourceData.area === editorData.area) {
      return;
    }

    const timer = setTimeout(async () => {
      setIsSaving(true);
      try {
        if (storeEnabled && window.api?.store) {
          await window.api.store.updateNote(editorData.id, editorData);
        } else {
          await window.api.notes.update(editorData.id, editorData);
        }
        await refreshAll();
      } catch (e) {
        console.error("Autosave failed", e);
      } finally {
        setIsSaving(false);
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [editorData, notesSource, storeEnabled, refreshAll]);

  const handleAdd = () => {
    setActiveNoteId('draft');
    setEditorData({ id: 'draft', title: '', body: '', area: selectedAreas[0] || '' });
    if (editor) editor.commands.setContent('');
    setTimeout(() => {
      const titleInput = document.getElementById('note-editor-title') as HTMLInputElement;
      if (titleInput) {
        titleInput.focus();
      }
    }, 50);
  };

  const handleSave = async () => {
    if (!editorData || !editorData.id) return;
    setIsSaving(true);
    try {
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateNote(editorData.id, editorData);
      } else {
        await window.api.notes.update(editorData.id, editorData);
      }
      await refreshAll();
      showToast('Uloženo', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editorData || !editorData.id) return;
    if (!await confirmDialog('Opravdu smazat poznámku?')) return;
    try {
      if (storeEnabled && window.api?.store) {
        await window.api.store.removeNote(editorData.id);
      } else {
        await window.api.notes.remove(editorData.id);
      }
      setActiveNoteId(null);
      refreshAll();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleArchive = async () => {
    if (!editorData || !editorData.id) return;
    try {
      const updated = { ...editorData, status: 'archived' };
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateNote(editorData.id, updated);
      } else {
        await window.api.notes.update(editorData.id, updated);
      }
      setActiveNoteId(null);
      refreshAll();
      showToast('Archivováno', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleTogglePin = async () => {
    if (!editorData || !editorData.id) return;
    try {
      const updated = { ...editorData, pinned: !editorData.pinned };
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateNote(editorData.id, updated);
      } else {
        await window.api.notes.update(editorData.id, updated);
      }
      setEditorData(updated);
      refreshAll();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const showSidebar = isSidebarOpen || !editorData;

  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 40px)', margin: '-16px', background: 'var(--bg-primary)' }}>
      {/* LEFT SIDEBAR: List */}
      <div style={{ 
        width: showSidebar ? '165px' : '0px', 
        opacity: showSidebar ? 1 : 0,
        overflow: 'hidden',
        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
        flexShrink: 0, 
        borderRight: showSidebar ? '1px solid var(--border-item)' : 'none', 
        display: 'flex', 
        flexDirection: 'column', 
        background: 'var(--bg-card)' 
      }}>
        <div style={{ padding: '16px', borderBottom: '1px solid var(--border-item)', display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button 
            onClick={() => setIsSidebarOpen(false)}
            title="Skrýt postranní panel"
            style={{ 
              background: 'transparent', border: 'none', cursor: 'pointer', 
              padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', 
              color: 'var(--text-secondary)', borderRadius: '6px', margin: '-4px 0'
            }} 
            onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} 
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            <PanelLeftClose size={18} />
          </button>
          <input 
            type="text" 
            className="input" 
            placeholder="Hledat..." 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ flex: 1, minWidth: 0, padding: '6px 8px', fontSize: '13px', borderRadius: '6px' }}
          />
          <button 
            onClick={handleAdd} 
            title="Nová poznámka"
            style={{ 
              width: '32px', height: '32px', padding: 0, flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center', 
              fontSize: '22px', fontWeight: 500, lineHeight: 1, margin: 0,
              color: 'var(--text-primary)', background: 'var(--bg-item)', 
              border: '1px solid var(--border-item)', borderRadius: '8px', cursor: 'pointer',
              boxShadow: '0 1px 2px rgba(0,0,0,0.1)'
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--border-item)'}
            onMouseLeave={e => e.currentTarget.style.background = 'var(--bg-item)'}
          >
            +
          </button>
        </div>
        
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {(() => {
            if (filtered.length === 0) {
              return (
                <div className="empty-state">
                  <FileText size={32} />
                  {t('notes_none')}
                </div>
              );
            }

            const now = new Date();
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
            const yesterday = today - 86400000;
            const previous7Days = today - 7 * 86400000;

            const groupedNotes = { pinned: [], today: [], yesterday: [], previous7Days: [], older: [] };

            const sortedFiltered = [...filtered].sort((a, b) => {
              const aTime = new Date(a.updated || a.created || a.date).getTime();
              const bTime = new Date(b.updated || b.created || b.date).getTime();
              return bTime - aTime;
            });

            sortedFiltered.forEach(n => {
              if (n.pinned) {
                groupedNotes.pinned.push(n);
              } else {
                const time = new Date(n.updated || n.created || n.date).getTime();
                if (time >= today) groupedNotes.today.push(n);
                else if (time >= yesterday) groupedNotes.yesterday.push(n);
                else if (time >= previous7Days) groupedNotes.previous7Days.push(n);
                else groupedNotes.older.push(n);
              }
            });

            // Sort pinned notes by order property (if missing, defaults to 0)
            groupedNotes.pinned.sort((a, b) => (a.order || 0) - (b.order || 0));

            const renderNoteItem = (n: any) => {
              const isActive = n.id === activeNoteId;
              const noteData = isActive && editorData ? editorData : n;
              const p = getPreview(noteData.body, t);
              const liveTitle = noteData.title && noteData.title !== t('notes_new') ? noteData.title : p.title;
              const area = areas.find(a => a.key === n.area);
              return (
                <div 
                  key={n.id}
                  data-id={n.id}
                  className={`note-item ${isActive ? 'is-active' : ''}`}
                  onClick={() => setActiveNoteId(n.id)}
                >
                  <div className="note-item__title">
                    {n.pinned && <span style={{ marginRight: '6px', color: 'var(--text-dimmed)', display: 'inline-flex', verticalAlign: 'text-bottom' }}><Pin size={14} fill="currentColor" /></span>}
                    {liveTitle}
                  </div>
                  <div className="note-item__preview">
                    {(p.title !== t('notes_new') ? p.title + ' ' : '') + (p.preview || '') || t('notes_no_text')}
                  </div>
                  <div className="note-item__meta">
                    <span>{fmtDate(n.updated || n.created || n.date)}</span>
                    {area && <span style={{ color: area.color }}>{area.label}</span>}
                  </div>
                </div>
              );
            };

            const PinnedNotesGroup = ({ items }: { items: any[] }) => {
              const listRef = useRef<HTMLDivElement>(null);
              
              useEffect(() => {
                if (!listRef.current || items.length === 0) return;
                const sortable = Sortable.create(listRef.current, {
                  animation: 150,
                  dataIdAttr: 'data-id',
                  delay: window.matchMedia('(pointer: coarse)').matches ? 200 : 0,
                  delayOnTouchOnly: true,
                  onEnd: async (evt) => {
                    if (evt.oldIndex === evt.newIndex) return;
                    
                    const newOrder = Array.from(listRef.current!.children).map((el: any) => el.dataset.id);
                    // Update all affected items
                    try {
                      for (let i = 0; i < newOrder.length; i++) {
                        const id = newOrder[i];
                        if (storeEnabled && window.api?.store) {
                          await window.api.store.updateNote(id, { order: i });
                        } else if (window.api?.notes) {
                          await window.api.notes.update(id, { order: i });
                        }
                      }
                      await refreshAll();
                    } catch (err: any) {
                      showToast(err.message, 'error');
                    }
                  }
                });
                return () => sortable.destroy();
              }, [items.length]);

              if (items.length === 0) return null;
              return (
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ padding: '8px 16px 4px', fontSize: '11px', fontWeight: 600, color: 'var(--text-ghost)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {t('notes_pinned')}
                  </div>
                  <div ref={listRef}>
                    {items.map(n => renderNoteItem(n))}
                  </div>
                </div>
              );
            };

            const renderGroup = (title: string, items: any[]) => {
              if (items.length === 0) return null;
              return (
                <div key={title} style={{ marginBottom: '16px' }}>
                  <div style={{ padding: '8px 16px 4px', fontSize: '11px', fontWeight: 600, color: 'var(--text-ghost)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {title}
                  </div>
                  {items.map(n => renderNoteItem(n))}
                </div>
              );
            };

            return (
              <>
                <PinnedNotesGroup items={groupedNotes.pinned} />
                {renderGroup(t('date_today'), groupedNotes.today)}
                {renderGroup(t('notes_yesterday'), groupedNotes.yesterday)}
                {renderGroup(t('notes_prev_7_days'), groupedNotes.previous7Days)}
                {renderGroup(t('notes_older'), groupedNotes.older)}
              </>
            );
          })()}
        </div>
      </div>

      {/* RIGHT PANE: Editor */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
        {!editorData ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-ghost)' }}>
            {t('notes_select_or_create')}
          </div>
        ) : (
          <>
            {/* Topbar */}
            <div style={{ padding: '12px 24px', borderBottom: '1px solid var(--border-item)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-primary)' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                {!isSidebarOpen && (
                  <button 
                    onClick={() => setIsSidebarOpen(true)}
                    title={t('notes_show_sidebar')}
                    style={{ 
                      background: 'transparent', border: 'none', cursor: 'pointer', 
                      padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', 
                      color: 'var(--text-secondary)',
                      borderRadius: '6px'
                    }} 
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} 
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <PanelLeft size={18} />
                  </button>
                )}

                <select 
                  className="input" 
                  value={editorData.area || ''} 
                  onChange={e => setEditorData({ ...editorData, area: e.target.value })}
                  style={{ width: '140px', padding: '4px 8px', fontSize: '13px' }}
                >
                  <option value="">Bez oblasti</option>
                  {areas.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
                </select>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-dimmed)', position: 'absolute', left: '50%', transform: 'translateX(-50%)' }}>
                {fmtDate(editorData.date)}
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <div style={{ display: 'flex', background: 'var(--bg-item)', border: '1px solid var(--border-item)', borderRadius: '8px', overflow: 'hidden' }}>
                  <button onClick={async () => {
                    try {
                      if (window.api?.notes?.exportPdf) {
                        const path = await window.api.notes.exportPdf(editorData.id);
                        if (path) showToast(t('notes_exported_pdf'), 'success');
                      }
                    } catch (e: any) { showToast(e.message, 'error'); }
                  }} title="Export PDF" style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}><FileText size={16} /></button>
                  <button onClick={async () => {
                    try {
                      if (window.api?.notes?.exportMarkdown) {
                        const path = await window.api.notes.exportMarkdown(editorData.id);
                        if (path) showToast(t('notes_exported_md'), 'success');
                      }
                    } catch (e: any) { showToast(e.message, 'error'); }
                  }} title="Export Markdown" style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}><Download size={16} /></button>

                  <button onMouseDown={e => { e.preventDefault(); editor?.chain().focus().toggleBold().run(); }} title={t('notes_bold')} style={{ background: editor?.isActive('bold') ? 'var(--bg-elevated)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editor?.isActive('bold') ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = editor?.isActive('bold') ? 'var(--bg-elevated)' : 'transparent'}><Bold size={16} /></button>
                  <button onMouseDown={e => { e.preventDefault(); editor?.chain().focus().toggleItalic().run(); }} title={t('notes_italic')} style={{ background: editor?.isActive('italic') ? 'var(--bg-elevated)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editor?.isActive('italic') ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = editor?.isActive('italic') ? 'var(--bg-elevated)' : 'transparent'}><Italic size={16} /></button>
                  <button onMouseDown={e => { e.preventDefault(); editor?.chain().focus().toggleBulletList().run(); }} title={t('notes_bullet_list')} style={{ background: editor?.isActive('bulletList') ? 'var(--bg-elevated)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editor?.isActive('bulletList') ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = editor?.isActive('bulletList') ? 'var(--bg-elevated)' : 'transparent'}><List size={16} /></button>
                  <button onMouseDown={e => { e.preventDefault(); editor?.chain().focus().toggleTaskList().run(); }} title={t('notes_task_list')} style={{ background: editor?.isActive('taskList') ? 'var(--bg-elevated)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editor?.isActive('taskList') ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = editor?.isActive('taskList') ? 'var(--bg-elevated)' : 'transparent'}><CheckSquareIcon size={16} /></button>
                  <button onClick={handleTogglePin} title={editorData.pinned ? t('notes_unpin') : t('notes_pin')} style={{ background: editorData.pinned ? 'var(--bg-elevated)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editorData.pinned ? 'var(--text-primary)' : 'var(--text-secondary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = editorData.pinned ? 'var(--bg-elevated)' : 'transparent'}><Pin size={16} fill={editorData.pinned ? 'currentColor' : 'none'} /></button>
                  <button onClick={handleArchive} title={t('action_archive')} style={{ background: 'transparent', border: 'none', borderLeft: '1px solid var(--border-item)', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}><Archive size={16} /></button>
                  <button onClick={handleDelete} title={t('action_delete')} style={{ background: 'transparent', border: 'none', borderLeft: '1px solid var(--border-item)', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,59,48,0.1)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}><Trash2 size={16} /></button>
                </div>
              </div>
            </div>
            
            {/* Editor Area */}
            <div style={{ flex: 1, padding: '24px 24px', overflowY: 'auto' }} onKeyDown={e => { if (e.metaKey && e.key === 's') { e.preventDefault(); handleSave(); } }}>
              <div style={{ maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', height: '100%' }}>
                <input 
                  id="note-editor-title"
                  value={editorData.title === t('notes_new') ? '' : (editorData.title || '')}
                  onChange={e => setEditorData({ ...editorData, title: e.target.value })}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      document.getElementById('note-editor-body')?.focus();
                    }
                  }}
                  placeholder=""
                  style={{ 
                    fontSize: '28px', fontWeight: 700, color: 'var(--text-primary)', 
                    border: 'none', background: 'transparent', outline: 'none', 
                    width: '100%', marginBottom: '8px'
                  }}
                />
                <EditorContent 
                  editor={editor} 
                  id="note-editor-body"
                  className="rich-editor tiptap-editor"
                  style={{ flex: 1, fontSize: '15px', lineHeight: 1.6, overflowY: 'visible', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
