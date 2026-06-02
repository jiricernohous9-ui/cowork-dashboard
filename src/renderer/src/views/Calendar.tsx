import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';

declare global {
  namespace JSX {
    interface IntrinsicElements {
      webview: any;
    }
  }
}

const GCAL_URL = 'https://calendar.google.com/calendar/r';

const VIEW_URLS: Record<string, string> = {
  day:   'https://calendar.google.com/calendar/r/day',
  week:  'https://calendar.google.com/calendar/r/week',
  month: 'https://calendar.google.com/calendar/r/month',
};

const INJECTED_CSS = `
  /* ===== nuclear layout clean: explicitly hide the non-calendar chrome elements ===== */
  body:not(.is-eventedit) header,
  body:not(.is-eventedit) #gb,
  body:not(.is-eventedit) [role="banner"],
  body:not(.is-eventedit) [data-panelid],
  body:not(.is-eventedit) footer {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
    min-width: 0 !important;
    min-height: 0 !important;
    padding: 0 !important;
    margin: 0 !important;
    overflow: hidden !important;
    flex: 0 0 0px !important;
  }

  /* Style the navigation sidebar container to take 0px space, but keep it visible for the Create button */
  body:not(.is-eventedit) [role="navigation"],
  body:not(.is-eventedit) nav,
  body:not(.is-eventedit) aside {
    display: block !important;
    width: 0 !important;
    height: 0 !important;
    min-width: 0 !important;
    min-height: 0 !important;
    padding: 0 !important;
    margin: 0 !important;
    border: none !important;
    overflow: visible !important;
    background: transparent !important;
    box-shadow: none !important;
    flex: 0 0 0px !important;
    z-index: 10 !important;
  }

  /* Hide all direct children of the navigation drawer except the first child (which contains Create button) */
  body:not(.is-eventedit) [role="navigation"] > div:nth-child(n+2),
  body:not(.is-eventedit) nav > div:nth-child(n+2),
  body:not(.is-eventedit) aside > div:nth-child(n+2) {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
    overflow: hidden !important;
  }

  /* Make the first child (Create button container) take 0px space but overflow visible */
  body:not(.is-eventedit) [role="navigation"] > div:first-child,
  body:not(.is-eventedit) nav > div:first-child,
  body:not(.is-eventedit) aside > div:first-child {
    position: absolute !important;
    width: 0 !important;
    height: 0 !important;
    min-width: 0 !important;
    min-height: 0 !important;
    padding: 0 !important;
    margin: 0 !important;
    overflow: visible !important;
    background: transparent !important;
    border: none !important;
  }

  /* Force the calendar grid to fill the entire viewport absolute/fixed, flush with the sidebar.
     This completely eliminates bottom gap, side gaps, and layout calculations bugs. */
  body:not(.is-eventedit) [role="main"] {
    position: fixed !important;
    top: 0 !important;
    left: 0 !important;
    right: 0 !important;
    bottom: 0 !important;
    width: 100% !important;
    height: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
    border: none !important;
    z-index: 1 !important;
    box-sizing: border-box !important;
    background: #121214 !important; /* Matches --bg-primary */
  }

  /* Remove any internal left margin/padding inside [role="main"] to eliminate the 2mm gap */
  body:not(.is-eventedit) [role="main"] [role="grid"],
  body:not(.is-eventedit) [role="main"] table,
  body:not(.is-eventedit) [role="main"] > div {
    margin-left: 0 !important;
    padding-left: 0 !important;
  }



  /* Ensure the html and body elements take full height and width without scrolling */
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    height: 100% !important;
    width: 100% !important;
    overflow: hidden !important;
  }
`;

import { useStore } from '../store';
import { useTranslation } from '../i18n';

export default function Calendar() {
  const [isLoading, setIsLoading] = useState(true);
  const [calTitle, setCalTitle] = useState('');
  const [activeView, setActiveView] = useState<'d' | 'w' | 'm'>('m');
  const [isTodayVisible, setIsTodayVisible] = useState(true);
  const webviewRef = useRef<any>(null);
  const drawerKillerRef = useRef<any>(null);
  const cssInjectedRef = useRef(false);
  
  const { t } = useTranslation();
  const getAreas = useStore(s => s.getAreas);
  const config = useStore(s => s.config);
  
  const areas = getAreas();
  const selectedAreas = useStore(s => s.selectedAreas);
  const areaFilterMode = useStore(s => s.areaFilterMode);

  // Build list of area LABELS that should be hidden
  const hiddenLabels = areas.filter(a => {
    if (areaFilterMode === 'inclusive') {
      return selectedAreas.length > 0 && !selectedAreas.includes(a.key);
    } else {
      return selectedAreas.length > 0 && selectedAreas.includes(a.key);
    }
  }).map(a => a.label);

  const hiddenLabelsStr = JSON.stringify(hiddenLabels);



  // Sync our sidebar filter state by hiding/showing events in the calendar DOM.
  // Uses a highly robust calendar-segment matching mechanism in the aria-label
  // to avoid false positives (e.g. matching an area name in the event title).
  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv || isLoading) return;

    const syncScript = `
      (function() {
        try {
          var hiddenLabels = ${JSON.stringify(hiddenLabels)};
          var hasFilter = hiddenLabels.length > 0;
          
          // Collect ALL event elements (grid chips, lists, day/week views)
          var events = document.querySelectorAll('[data-eventid], [data-eventchip], li[data-eventid]');
          
          events.forEach(function(ev) {
            if (!hasFilter) {
              ev.style.removeProperty('display');
              return;
            }
            
            // Get the aria-label which contains event metadata including the calendar name
            var label = ev.getAttribute('aria-label') || ev.innerText || '';
            var parts = label.split(',');
            
            // Extract calendar name by looking for "Calendar: <name>" or "Kalendář: <name>" segment
            var calName = '';
            for (var j = 0; j < parts.length; j++) {
              var part = parts[j].trim();
              var m = part.match(/^(kalendář|calendar|kalender|agenda|calendario|kalendar)\\s*:\\s*(.+)$/i);
              if (m) {
                calName = m[2].trim();
                break;
              }
            }
            
            // Fallback: search for the calendar name in the segments after the title (segment 0)
            var shouldHide = false;
            if (calName) {
              hiddenLabels.forEach(function(hl) {
                if (calName === hl || calName.indexOf(hl) !== -1 || hl.indexOf(calName) !== -1) {
                  shouldHide = true;
                }
              });
            } else if (parts.length > 1) {
              for (var k = 1; k < parts.length; k++) {
                var segment = parts[k].trim();
                // Skip common status/time/organizer fields to prevent false matches
                if (segment.match(/^(organizátor|organizer|stav|status|přijato|accepted|zúčastním|declined|odmítnuto|owner|vlastník)/i)) {
                  continue;
                }
                hiddenLabels.forEach(function(hl) {
                  if (segment === hl || segment.indexOf(hl) !== -1 || hl.indexOf(segment) !== -1) {
                    shouldHide = true;
                  }
                });
              }
            }
            
            if (shouldHide) {
              ev.style.setProperty('display', 'none', 'important');
            } else {
              ev.style.removeProperty('display');
            }
          });
        } catch (e) {
          console.error("GCal Filter Error:", e);
        }
      })();
    `;
    
    // Run immediately
    wv.executeJavaScript(syncScript).catch(() => {});
    
    // Re-apply periodically (Google Calendar re-renders events on scroll/navigation)
    const intervalId = setInterval(() => {
      if (webviewRef.current) {
        webviewRef.current.executeJavaScript(syncScript).catch(() => {});
      }
    }, 800);

    return () => clearInterval(intervalId);
  }, [hiddenLabelsStr, isLoading]);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv) return;

    const interval = setInterval(() => {
      if (isLoading) return;

      wv.executeJavaScript(`
        (function() {
          try {
            var btns = Array.from(document.querySelectorAll('div[role="button"], button'));
            var todayBtn = btns.find(b => {
              var t = (b.innerText || '').trim().toLowerCase();
              return t === 'today' || t === 'dnes';
            });
            if (todayBtn) {
              return todayBtn.hasAttribute('disabled') || todayBtn.getAttribute('aria-disabled') === 'true';
            }
            return false;
          } catch(e) { return false; }
        })()
      `).then((res: boolean) => {
        setIsTodayVisible(res);
      }).catch(() => {});
    }, 500);

    return () => clearInterval(interval);
  }, [isLoading]);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv) return;

    const dismissLoader = () => {
      if (cssInjectedRef.current) {
        setIsLoading(false);
      }
    };

    const onDomReady = () => {
      wv.insertCSS(INJECTED_CSS)
        .then(() => {
          cssInjectedRef.current = true;
          // Wait 250ms for Google Calendar layout engine to calculate with new styles before hiding loader
          setTimeout(() => setIsLoading(false), 250);
        })
        .catch(() => {
          cssInjectedRef.current = true;
          setIsLoading(false);
        });

      // Temporarily dump the Create button DOM tree to inspect classes and styles
      wv.executeJavaScript(`
        (function dumpCreateBtnTree() {
          console.log("=== DUMPING CREATE BUTTON TREE ===");
          var textEl = Array.from(document.querySelectorAll('*')).find(function(el) {
            var t = (el.innerText || '').trim();
            return t === 'Vytvořit' || t === 'Create';
          });
          if (!textEl) {
            console.log("Could not find text element 'Vytvořit' or 'Create'");
            return;
          }
          console.log("Found text element: " + textEl.tagName + " Class: " + textEl.className);
          var el = textEl;
          var depth = 0;
          var lines = [];
          while (el && depth < 10) {
            var rect = el.getBoundingClientRect();
            var styles = window.getComputedStyle(el);
            lines.push("Depth " + depth + ": Tag=" + el.tagName + " Class='" + el.className + "' ID=" + el.id + 
                       " rect=[" + rect.top + "," + rect.left + "," + rect.width + "," + rect.height + "]" + 
                       " bg=" + styles.backgroundColor + " opacity=" + styles.opacity + " display=" + styles.display);
            el = el.parentElement;
            depth++;
          }
          console.error("CREATE_BUTTON_TREE:\\n" + lines.join("\\n"));
        })();
      `).catch(() => {});
      
      // Aggressively hide the Google Calendar left drawer via JS (fallback)
      wv.executeJavaScript(`
        (function hideGCalDrawer() {
          console.log("--- GCAL DEBUG: SEARCHING FOR CREATE BUTTON ---");
          var elements = Array.from(document.querySelectorAll('*'));
          var createElements = elements.filter(function(el) {
            var t = (el.innerText || '').trim().toLowerCase();
            return (t === 'vytvořit' || t === 'create') && (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || el.className.includes('create'));
          });
          console.log("Found matching text elements count: " + createElements.length);
          createElements.forEach(function(el, idx) {
            console.log("Match " + idx + ": Tag=" + el.tagName + ", Class=" + el.className + ", OuterHTML=" + el.outerHTML.substring(0, 300));
            var parent = el.parentElement;
            var depth = 0;
            while (parent && depth < 5) {
              console.log("  Parent " + depth + ": Tag=" + parent.tagName + ", Class=" + parent.className + ", ID=" + parent.id);
              parent = parent.parentElement;
              depth++;
            }
          });
          
          var byAttr = document.querySelector('[data-action="create"]');
          console.log("by data-action=create: " + (byAttr ? byAttr.outerHTML.substring(0, 300) : "not found"));
          var byClass = document.querySelector('.Nk9kNe');
          console.log("by .Nk9kNe: " + (byClass ? byClass.outerHTML.substring(0, 300) : "not found"));

          // Natively collapse the sidebar drawer by clicking the burger menu if it is expanded
          var burgerBtn = document.querySelector('button[aria-label*="menu" i]') ||
                          document.querySelector('button[aria-label*="nabídka" i]') ||
                          document.querySelector('button[aria-expanded="true"]');
          if (burgerBtn && burgerBtn.getAttribute('aria-expanded') === 'true') {
            burgerBtn.click();
            window.dispatchEvent(new Event('resize'));
          }
          
          // Clean up any old relocated/orphaned buttons from previous sessions
          var oldRelocated = document.querySelectorAll('[data-relocated="true"]');
          oldRelocated.forEach(function(el) {
            el.remove();
          });
          var bodyButtons = Array.from(document.body.childNodes).filter(function(n) {
            return n.nodeType === 1 && n.getAttribute && n.getAttribute('data-custom-create-btn') === 'true';
          });
          bodyButtons.forEach(function(btn) {
            btn.remove();
          });



          var allElements = document.querySelectorAll('div, aside, nav, section');
          allElements.forEach(function(el) {
            var text = el.innerText || '';
            if ((text.includes('Moje kalendáře') || text.includes('My calendars') || 
                 text.includes('Jiné kalendáře') || text.includes('Other calendars')) &&
                 (text.includes('Hledat lidi') || text.includes('Search for people'))) {
              var rect = el.getBoundingClientRect();
              if (rect.width > 150 && rect.width < 400 && rect.height > window.innerHeight * 0.4) {
                el.style.setProperty('display', 'none', 'important');
                el.style.setProperty('width', '0', 'important');
                el.style.setProperty('min-width', '0', 'important');
                window.dispatchEvent(new Event('resize'));
              }
            }
          });

          setTimeout(function() {
            var toggleBtn = 
              document.querySelector('button[data-tooltip*="side panel" i]') ||
              document.querySelector('button[data-tooltip*="Side panel" i]') ||
              document.querySelector('button[data-tooltip*="postranní panel" i]') ||
              document.querySelector('button[aria-label*="side panel" i]') ||
              document.querySelector('button[aria-label*="postranní panel" i]');
            
            if (toggleBtn) {
              var container = toggleBtn;
              for (var i = 0; i < 8; i++) {
                if (!container.parentElement) break;
                container = container.parentElement;
                var rect = container.getBoundingClientRect();
                if (rect.width > 20 && rect.width < 80 && rect.height > window.innerHeight * 0.5) {
                  container.style.setProperty('display', 'none', 'important');
                  break;
                }
              }
            }
            
            var closeBtn = document.querySelector('[data-tooltip="Close side panel"]') ||
                           document.querySelector('[data-tooltip="Zavřít postranní panel"]');
            if (closeBtn) closeBtn.click();
            
            window.dispatchEvent(new Event('resize'));
          }, 2000);
          
          setTimeout(hideGCalDrawer, 2000);
          setTimeout(hideGCalDrawer, 4000);
          setTimeout(hideGCalDrawer, 8000);
        })();
      `).catch(() => {});
      
      // Persistent drawer-hiding poll — Google Calendar sometimes re-shows the drawer/footer
      const drawerKiller = setInterval(() => {
        if (!webviewRef.current) return;
        webviewRef.current.executeJavaScript(`
          (function() {
            // Natively collapse the sidebar drawer by clicking the burger menu if it is expanded
            var burgerBtn = document.querySelector('button[aria-label*="menu" i]') ||
                            document.querySelector('button[aria-label*="nabídka" i]') ||
                            document.querySelector('button[aria-expanded="true"]');
            if (burgerBtn && burgerBtn.getAttribute('aria-expanded') === 'true') {
              burgerBtn.click();
              window.dispatchEvent(new Event('resize'));
            }

            var footer = document.querySelector('footer');
            if (footer && footer.style.display !== 'none') {
              footer.style.setProperty('display', 'none', 'important');
            }
            
            // Clean up any old relocated/orphaned buttons from previous sessions
            var oldRelocated = document.querySelectorAll('[data-relocated="true"]');
            oldRelocated.forEach(function(el) {
              el.remove();
            });
            var bodyButtons = Array.from(document.body.childNodes).filter(function(n) {
              return n.nodeType === 1 && n.getAttribute && n.getAttribute('data-custom-create-btn') === 'true';
            });
            bodyButtons.forEach(function(btn) {
              btn.remove();
            });



            // Hide left sidebar drawer containing mini-calendar
            var allElements = document.querySelectorAll('div, aside, nav, section');
            allElements.forEach(function(el) {
              var text = el.innerText || '';
              if ((text.includes('Moje kalendáře') || text.includes('My calendars') || 
                   text.includes('Jiné kalendáře') || text.includes('Other calendars')) &&
                   (text.includes('Hledat lidi') || text.includes('Search for people'))) {
                var rect = el.getBoundingClientRect();
                if (rect.width > 150 && rect.width < 400 && rect.height > window.innerHeight * 0.4) {
                  el.style.setProperty('display', 'none', 'important');
                  el.style.setProperty('width', '0', 'important');
                  el.style.setProperty('min-width', '0', 'important');
                  window.dispatchEvent(new Event('resize'));
                }
              }
            });

            // Hide bottom bar containing policies/terms
            var links = document.querySelectorAll('a[href*="policies"], a[href*="terms"], a[href*="support.google.com"]');
            links.forEach(function(a) {
              var el = a;
              for (var i = 0; i < 5; i++) {
                if (!el.parentElement) break;
                el = el.parentElement;
                var rect = el.getBoundingClientRect();
                if (rect.height > 0 && rect.height < 60) {
                  if (el.style.display !== 'none') {
                    el.style.setProperty('display', 'none', 'important');
                    el.style.setProperty('height', '0', 'important');
                    el.style.setProperty('padding', '0', 'important');
                    el.style.setProperty('margin', '0', 'important');
                    window.dispatchEvent(new Event('resize'));
                  }
                }
              }
            });
          })();
        `).catch(() => {});
      }, 1500);
      drawerKillerRef.current = drawerKiller;
    };

    const onNewWindow = (e: any) => {
      const url = e.url || '';
      if (!url) return;
      if (url.includes('google.com') || url.includes('accounts.google.com')) {
        wv.loadURL(url);
      }
    };

    const updateTitle = () => {
      try {
        const title = wv.getTitle();
        if (title) {
          const parts = title.split(' - ');
          let datePart = parts.find((p: string) => !p.toLowerCase().includes('google') && !p.includes('@') && !p.toLowerCase().includes('kalendář') && !p.toLowerCase().includes('calendar'));
          if (datePart) {
            datePart = datePart.trim();
            if (datePart.toLowerCase().startsWith('týden od ')) {
              datePart = datePart.substring(9);
            } else if (datePart.toLowerCase().startsWith('week of ')) {
              datePart = datePart.substring(8);
            }
            
            datePart = datePart.replace(/^[a-zA-Zá-žÁ-Ž]+,\s*/, '');
            datePart = datePart.replace(/,?\s*20\d\d/g, '');
            datePart = datePart.charAt(0).toUpperCase() + datePart.slice(1);
            setCalTitle(datePart.trim());
          }
        }
      } catch (err) {}
    };

    const onNavigate = (e: any) => {
      const url = e.url || '';
      
      if (url.includes('workspace.google.com')) {
        wv.loadURL('https://accounts.google.com/ServiceLogin?continue=https://calendar.google.com/calendar/r');
        return;
      }

      const isEdit = url.includes('eventedit');
      wv.executeJavaScript(`
        if (${isEdit}) {
          document.body.classList.add('is-eventedit');
          window.scrollTo(0, 0);
        } else {
          document.body.classList.remove('is-eventedit');
        }
      `).catch(() => {});
    };

    wv.addEventListener('dom-ready', onDomReady);
    wv.addEventListener('console-message', (e: any) => {
      console.log('GCAL WEBVIEW CONSOLE:', e.message);
    });
    wv.addEventListener('did-stop-loading', dismissLoader);
    wv.addEventListener('did-finish-load', dismissLoader);
    wv.addEventListener('new-window', onNewWindow);
    wv.addEventListener('page-title-updated', updateTitle);
    wv.addEventListener('did-navigate-in-page', onNavigate);
    wv.addEventListener('did-navigate', onNavigate);

    const fallbackTimer = setTimeout(() => {
      cssInjectedRef.current = true;
      setIsLoading(false);
    }, 12_000);

    return () => {
      wv.removeEventListener('dom-ready', onDomReady);
      wv.removeEventListener('did-stop-loading', dismissLoader);
      wv.removeEventListener('did-finish-load', dismissLoader);
      wv.removeEventListener('new-window', onNewWindow);
      wv.removeEventListener('page-title-updated', updateTitle);
      wv.removeEventListener('did-navigate-in-page', onNavigate);
      wv.removeEventListener('did-navigate', onNavigate);
      clearTimeout(fallbackTimer);
      if (drawerKillerRef.current) clearInterval(drawerKillerRef.current);
    };
  }, []);

  const trigger = (key: string) => {
    if (['d', 'w', 'm'].includes(key)) {
      setActiveView(key as 'd' | 'w' | 'm');
    }
    const wv = webviewRef.current;
    if (!wv) return;
    
    try {
      // Use Electron's native input event injection for 100% reliable hotkeys
      const code = key.toUpperCase();
      wv.sendInputEvent({ type: 'keyDown', keyCode: code });
      wv.sendInputEvent({ type: 'char', keyCode: code });
      wv.sendInputEvent({ type: 'keyUp', keyCode: code });
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', flex: 1, minHeight: 0 }}>
      <div style={{ padding: '16px 20px', flexShrink: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ fontSize: '20px', fontWeight: 600, margin: 0, letterSpacing: '-0.2px' }}>
            {calTitle || t('cal_loading_title')}
          </h1>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            {/* Dnes & Navigation Group */}
            <div style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-item)', borderRadius: '8px', padding: '3px' }}>
              <button 
                onClick={() => trigger('t')}
                style={{ 
                  background: 'transparent', border: 'none', cursor: 'pointer', 
                  padding: '4px 14px', fontSize: '13px', fontWeight: 500, 
                  color: isTodayVisible ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' 
                }}
                onMouseEnter={e => !isTodayVisible && (e.currentTarget.style.color = 'var(--text-primary)')}
                onMouseLeave={e => !isTodayVisible && (e.currentTarget.style.color = 'var(--text-secondary)')}
              >
                {t('cal_today')}
              </button>
              <button 
                onClick={() => trigger('p')}
                style={{ 
                  background: 'transparent', border: 'none', cursor: 'pointer', 
                  padding: '4px 8px', display: 'flex', alignItems: 'center', 
                  color: 'var(--text-secondary)', marginLeft: '2px'
                }}
                onMouseEnter={e => e.currentTarget.style.color = 'var(--text-primary)'}
                onMouseLeave={e => e.currentTarget.style.color = 'var(--text-secondary)'}
              >
                <ChevronLeft size={16} />
              </button>
              <button 
                onClick={() => trigger('n')}
                style={{ 
                  background: 'transparent', border: 'none', cursor: 'pointer', 
                  padding: '4px 8px', display: 'flex', alignItems: 'center', 
                  color: 'var(--text-secondary)' 
                }}
                onMouseEnter={e => e.currentTarget.style.color = 'var(--text-primary)'}
                onMouseLeave={e => e.currentTarget.style.color = 'var(--text-secondary)'}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {/* View Segmented Control */}
            <div style={{ display: 'flex', gap: '2px', background: 'var(--bg-item)', borderRadius: '8px', padding: '3px' }}>
              <button 
                style={{ 
                  background: activeView === 'd' ? 'var(--bg-elevated)' : 'transparent', 
                  boxShadow: activeView === 'd' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', 
                  color: activeView === 'd' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '4px 14px', 
                  fontSize: '13px', fontWeight: 500, transition: 'all 0.2s'
                }}
                onMouseEnter={e => !activeView && (e.currentTarget.style.color = 'var(--text-primary)')}
                onMouseLeave={e => activeView !== 'd' && (e.currentTarget.style.color = 'var(--text-secondary)')}
                onClick={() => trigger('d')}
              >{t('cal_day')}</button>
              <button 
                style={{ 
                  background: activeView === 'w' ? 'var(--bg-elevated)' : 'transparent', 
                  boxShadow: activeView === 'w' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', 
                  color: activeView === 'w' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '4px 14px', 
                  fontSize: '13px', fontWeight: 500, transition: 'all 0.2s'
                }}
                onMouseEnter={e => !activeView && (e.currentTarget.style.color = 'var(--text-primary)')}
                onMouseLeave={e => activeView !== 'w' && (e.currentTarget.style.color = 'var(--text-secondary)')}
                onClick={() => trigger('w')}
              >{t('cal_week')}</button>
              <button 
                style={{ 
                  background: activeView === 'm' ? 'var(--bg-elevated)' : 'transparent', 
                  boxShadow: activeView === 'm' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', 
                  color: activeView === 'm' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '4px 14px', 
                  fontSize: '13px', fontWeight: 500, transition: 'all 0.2s'
                }}
                onMouseEnter={e => !activeView && (e.currentTarget.style.color = 'var(--text-primary)')}
                onMouseLeave={e => activeView !== 'm' && (e.currentTarget.style.color = 'var(--text-secondary)')}
                onClick={() => trigger('m')}
              >{t('cal_month')}</button>
            </div>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        <webview 
          ref={webviewRef}
          src={GCAL_URL}
          partition="persist:gcal"
          useragent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, border: 'none' }}
        />
      </div>

      {isLoading && (
        <div className="gcal-wv-loader" style={{ transition: 'opacity 0.3s' }}>
          <div className="gcal-wv-loader__spinner"></div>
          <p className="gcal-wv-loader__text">{t('cal_loading_text')}</p>
          <p className="gcal-wv-loader__hint">{t('cal_loading_hint')}</p>
        </div>
      )}
    </div>
  );
}
