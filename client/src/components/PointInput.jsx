import { useEffect, useRef, useState } from 'react';
import { Crosshair, X } from 'lucide-react';

export default function PointInput({ kind, label, point, maps, picking, onChoose, onClear, onPick }) {
  const input = useRef(null);
  const [searchError, setSearchError] = useState('');
  const filled = Boolean(point);

  useEffect(() => {
    if (!maps || filled) return undefined;
    const slot = input.current;
    let active = true;
    let widget;
    let selection = 0;
    setSearchError('');

    async function select(event) {
      const selected = ++selection;
      try {
        const place = event.placePrediction.toPlace();
        await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
        if (!active || selected !== selection || !place.location) return;
        const title = place.formattedAddress || place.displayName || event.placePrediction.text.toString();
        onChoose({ ...place.location.toJSON(), label: title });
      } catch {
        if (active && selected === selection) showSearchError();
      }
    }

    function showSearchError() {
      setSearchError('Поиск адресов недоступен. Выберите точку на карте.');
    }

    maps.importLibrary('places').then(({ PlaceAutocompleteElement }) => {
      if (!active) return;
      widget = new PlaceAutocompleteElement({ includedRegionCodes: ['by'], requestedLanguage: 'ru' });
      widget.setAttribute('aria-label', label);
      widget.setAttribute('placeholder', 'Город, адрес или место');
      widget.addEventListener('gmp-select', select);
      widget.addEventListener('gmp-error', showSearchError);
      slot.append(widget);
    }).catch(() => { if (active) showSearchError(); });

    return () => {
      active = false;
      widget?.removeEventListener('gmp-select', select);
      widget?.removeEventListener('gmp-error', showSearchError);
      widget?.remove();
    };
  }, [maps, filled, label, onChoose]);

  return (
    <div className="waypoint">
      <div className="waypoint-label">
        <span className={'waypoint-dot ' + kind} />
        {label}
      </div>
      <div className="waypoint-row">
        {point ? (
          <div className="point-value"><span title={point.label}>{point.label}</span>
            <button type="button" className="icon-inline" aria-label={'Очистить: ' + label} onClick={onClear}><X size={15} /></button>
          </div>
        ) : maps ? (
          <div className="address-slot" ref={input} />
        ) : (
          <button type="button" className="point-value placeholder" onClick={onPick}>Город, адрес или место</button>
        )}
        <button type="button" className="point-pick" title={'Выбрать на карте: ' + label} aria-label={'Выбрать на карте: ' + label}
          aria-pressed={picking} onClick={onPick}><Crosshair size={19} /></button>
      </div>
      {!point && searchError && <p className="field-note">{searchError}</p>}
    </div>
  );
}
