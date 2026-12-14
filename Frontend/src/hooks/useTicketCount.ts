import { useState, useEffect, useRef, useCallback, ChangeEvent } from 'react';

export const ITEM_H = 48;
export const VISIBLE = 5;

// Bell Curve ticket count: the desktop ± / wheel / typed counter and the
// mobile drum picker.
export function useTicketCount() {
  const [bulkCount, setBulkCount] = useState(1);
  const [bulkInputStr, setBulkInputStr] = useState('1');
  const [countBounce, setCountBounce] = useState(false);
  const [showPickerModal, setShowPickerModal] = useState(false);
  const [tempCount, setTempCount] = useState(1);
  const scrollZoneRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showPickerModal && pickerRef.current) {
      pickerRef.current.scrollTop = (tempCount - 1) * ITEM_H;
    }
  }, [showPickerModal]); // eslint-disable-line react-hooks/exhaustive-deps

  const adjustCount = useCallback((delta: number) => {
    setBulkCount(prev => {
      const next = Math.max(1, Math.min(20, prev + delta));
      setBulkInputStr(String(next));
      return next;
    });
    setCountBounce(true);
    setTimeout(() => setCountBounce(false), 180);
  }, []);

  useEffect(() => {
    const el = scrollZoneRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      adjustCount(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [adjustCount]);

  const handleCountInput = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '');
    setBulkInputStr(raw);
    const n = parseInt(raw, 10);
    if (!isNaN(n) && n >= 1 && n <= 20) setBulkCount(n);
  };

  const handleCountBlur = () => {
    const n = parseInt(bulkInputStr, 10);
    const clamped = isNaN(n) || n < 1 ? 1 : Math.min(20, n);
    setBulkCount(clamped);
    setBulkInputStr(String(clamped));
  };

  const openPicker = () => {
    setTempCount(bulkCount);
    setShowPickerModal(true);
  };

  const handlePickerScroll = () => {
    const el = pickerRef.current;
    if (!el) return;
    const index = Math.round(el.scrollTop / ITEM_H);
    setTempCount(Math.max(1, Math.min(20, index + 1)));
  };

  const confirmPicker = () => {
    setBulkCount(tempCount);
    setBulkInputStr(String(tempCount));
    setShowPickerModal(false);
  };

  return {
    bulkCount, bulkInputStr, countBounce, showPickerModal, setShowPickerModal, tempCount,
    scrollZoneRef, pickerRef, adjustCount, handleCountInput, handleCountBlur,
    openPicker, handlePickerScroll, confirmPicker,
    drumPadding: Math.floor(VISIBLE / 2) * ITEM_H,
  };
}

export type TicketCount = ReturnType<typeof useTicketCount>;
