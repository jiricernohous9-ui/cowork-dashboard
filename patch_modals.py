import re

def patch_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()
    
    # 1. Ensure framer-motion is imported
    if "import { motion, AnimatePresence }" not in content and "import { AnimatePresence, motion }" not in content:
        content = content.replace("import React, { useState, useEffect } from 'react';", "import React, { useState, useEffect } from 'react';\nimport { motion, AnimatePresence } from 'framer-motion';")
    
    # 2. Replace {isModalOpen && ( <div className="modal-backdrop"> <div className="modal">...</div> </div> )}
    # Actually, we need to wrap with <AnimatePresence>
    
    old_modal_start = """      {isModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>"""
          
    new_modal_start = """      <AnimatePresence>
        {isModalOpen && (
          <motion.div 
            className="modal-backdrop" 
            onClick={() => setIsModalOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <motion.div 
              className="modal" 
              onClick={e => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', damping: 25, stiffness: 400 }}
            >"""
            
    content = content.replace(old_modal_start, new_modal_start)
    
    # We must also close AnimatePresence
    old_modal_end = """          </div>
        </div>
      )}"""
      
    new_modal_end = """            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>"""
      
    content = content.replace(old_modal_end, new_modal_end)
    
    # Do the same for Note Modal if it exists (e.g. isNoteModalOpen)
    # Deadlines and Reminders both have notes modals? Wait, Notes modal was moved. Let's check if there is Note modal.
    # We will just write the file back.
    with open(filepath, 'w') as f:
        f.write(content)

patch_file('src/renderer/src/views/Reminders.tsx')
patch_file('src/renderer/src/views/Deadlines.tsx')

print("Modals patched.")
