import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export default function PanelDialog({ title, titleId, onClose, className = '', children }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog ref={ref} className={'key-dialog panel-dialog ' + className} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault();
      onClose();
    }}>
      <button className="dialog-close" type="button" aria-label="Закрыть" onClick={onClose}><X size={20} /></button>
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  );
}
