import { useState, useEffect, useCallback } from 'react';
import { fetchLotteryData } from '../dataService';
import type { LotteryResult } from '../types';

export function useLotteryData() {
  const [data, setData] = useState<LotteryResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const results = await fetchLotteryData();
      setData(results);
      setError(null);
    } catch (err) {
      setError('Failed to load lottery data. Please try again later.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return { data, loading, error, loadData };
}
